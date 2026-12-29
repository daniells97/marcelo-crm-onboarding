import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  freeSlots, getCalendar, ghl, listCustomValues, listUsers, updateCustomValue, type Calendar,
} from "@/lib/ghl/client";
import { CAL_ID_CV, isYes, maxPerDay, normalizeReunion, type OnboardingData } from "./fields";
import { logEvent } from "./events";

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function getData(locationId: string): Promise<OnboardingData> {
  const [row] = await db().select().from(schema.onboardingResponses)
    .where(eq(schema.onboardingResponses.locationId, locationId));
  if (!row) throw new Error("No hay respuestas de onboarding para esta subcuenta");
  return row.data as OnboardingData;
}

/** Calendario del onboarding ya creado: BD → valor personalizado onboarding_cal_id. */
async function existingCalendarId(locationId: string): Promise<string | null> {
  const [loc] = await db().select({ calendarId: schema.locations.calendarId }).from(schema.locations)
    .where(eq(schema.locations.locationId, locationId));
  if (loc?.calendarId) return loc.calendarId;
  const cv = (await listCustomValues(locationId)).find((v) => v.name === CAL_ID_CV);
  return cv?.value || null;
}

async function rememberCalendar(locationId: string, calendarId: string) {
  await db().update(schema.locations).set({ calendarId }).where(eq(schema.locations.locationId, locationId));
  const cv = (await listCustomValues(locationId)).find((v) => v.name === CAL_ID_CV);
  if (cv && cv.value !== calendarId) await updateCustomValue(locationId, cv, calendarId);
}

/**
 * Rama "calendario" de Onboarding Process. A diferencia de n8n, si el calendario
 * del onboarding ya existe se actualiza en vez de crear otro (evita duplicados).
 */
export async function ensureCalendar(locationId: string): Promise<{ calendarId: string; created: boolean } | { skipped: string }> {
  const d = await getData(locationId);
  if (isYes(d.cal_omitir)) { await logEvent(locationId, "calendar", "skipped", { motivo: "cal_omitir" }); return { skipped: "cal_omitir" }; }
  if (!d.cal_nombre) { await logEvent(locationId, "calendar", "skipped", { motivo: "sin_nombre" }); return { skipped: "sin_nombre" }; }

  const users = await listUsers(locationId);
  // n8n usaba users[0]; se prefiere el usuario cuyo correo coincide con el del onboarding.
  const user = users.find((u) => d.email && u.email?.toLowerCase() === d.email.toLowerCase()) ?? users[0];
  if (!user) throw new Error("La subcuenta no tiene usuarios para asignar al calendario");

  const duracion = Number.parseInt(d.cal_duracion ?? "", 10) || 30;
  const kind = normalizeReunion(d.cal_reunion);
  // Llamada: número del negocio · Presencial/custom: link o dirección indicada · Videollamadas: lo genera GHL.
  const where = kind === "outbound_call" ? d.telefono ?? "" : kind === "physical" || kind === "custom" ? d.meet ?? "" : "";
  const locationConfigurations = [{ kind, location: where }];
  const gestion = isYes(d.cal_gestion);
  const body = {
    locationId,
    name: d.cal_nombre,
    description: `Agenda tu cita con ${d.nombre_empresa ?? ""}`.trim(),
    isActive: true,
    calendarType: "personal",
    teamMembers: [{ userId: user.id, priority: 0.5, isPrimary: true, locationConfigurations }],
    slotDuration: duracion, slotDurationUnit: "mins",
    slotInterval: duracion, slotIntervalUnit: "mins",
    slotBuffer: 0, slotBufferUnit: "mins",
    appoinmentPerSlot: 1,
    appoinmentPerDay: maxPerDay(d.cal_max_dia),
    calendarCoverImage: d.logo ?? "",
    autoConfirm: true,
    allowReschedule: gestion,
    allowCancellation: gestion,
    allowBookingAfter: 1, allowBookingAfterUnit: "days",
    allowBookingFor: 14, allowBookingForUnit: "days",
    eventTitle: "{{contact.name}}",
    eventColor: d.color_primario || "#039be5",
    widgetType: "classic",
    formSubmitType: "ThankYouMessage",
    formSubmitThanksMessage: "Gracias! Tu cita ha sido agendada correctamente.",
    locationConfigurations,
  };

  const prevId = await existingCalendarId(locationId);
  const prev = prevId ? await getCalendar(locationId, prevId) : null;
  if (prev) {
    const { locationId: _l, ...update } = body;
    await ghl(locationId, `/calendars/${prev.id}`, { method: "PUT", json: update });
    await rememberCalendar(locationId, prev.id);
    await logEvent(locationId, "calendar", "ok", { calendarId: prev.id, accion: "actualizado" });
    return { calendarId: prev.id, created: false };
  }

  const slug = `${slugify(d.cal_nombre || `${d.nombre_empresa}-citas`)}-${Date.now().toString().slice(-4)}`;
  const r = await ghl<{ calendar: Calendar }>(locationId, "/calendars/", {
    method: "POST", json: { ...body, slug, widgetSlug: slug },
  });
  await rememberCalendar(locationId, r.calendar.id);
  await logEvent(locationId, "calendar", "ok", { calendarId: r.calendar.id, accion: "creado" });
  return { calendarId: r.calendar.id, created: true };
}

const PROVIDERS = [
  { kind: "zoom_conference", proveedor: "Zoom" },
  { kind: "ms_teams_conference", proveedor: "Microsoft Teams" },
  { kind: "google_conference", proveedor: "Google Meet" },
] as const;

export type ConferencingResult =
  | { status: "ok"; proveedor: string; mensaje: string }
  | { status: "pendiente"; proveedor: null; mensaje: string };

/**
 * Rama "verificar_calendario": prueba cada proveedor de videollamada creando una
 * cita de prueba y viendo si GHL genera el link. Mejoras frente a n8n: usa el
 * calendario del onboarding (no calendars[0]), borra SIEMPRE la cita de prueba y,
 * si ningún proveedor sirve, restaura la configuración original del calendario.
 */
export async function verifyConferencing(locationId: string): Promise<ConferencingResult> {
  const d = await getData(locationId);
  const calId = await existingCalendarId(locationId);
  const cal = calId ? await getCalendar(locationId, calId) : null;
  if (!cal) throw new Error("La subcuenta aún no tiene calendario de onboarding");
  const member = cal.teamMembers?.[0];
  if (!member) throw new Error("El calendario no tiene miembros asignados");

  // Contacto de prueba: el propio negocio (upsert por email/teléfono, no se borra).
  const contact = await ghl<{ contact: { id: string } }>(locationId, "/contacts/upsert", {
    method: "POST",
    json: { locationId, firstName: d.nombre_empresa || "Prueba onboarding", email: d.email || undefined, phone: d.telefono || undefined },
  });

  const original = member.locationConfigurations ?? [];
  const setKind = (locationConfigurations: { kind: string; location?: string }[]) =>
    ghl(locationId, `/calendars/${cal.id}`, {
      method: "PUT",
      json: { teamMembers: [{ userId: member.userId, priority: member.priority ?? 0.5, isPrimary: true, locationConfigurations }] },
    });

  const duration = (cal.slotDuration ?? 30) * 60_000;
  // Primero el proveedor que eligió el cliente; luego los demás.
  const preferred = normalizeReunion(d.cal_reunion);
  const order = [...PROVIDERS].sort((a, b) => Number(b.kind === preferred) - Number(a.kind === preferred));
  for (const p of order) {
    try {
      await setKind([{ kind: p.kind, location: "" }]);
      const [slot] = await freeSlots(locationId, cal.id);
      if (!slot) throw new Error("El calendario no tiene horarios libres en 7 días");
      const appt = await ghl<{ id: string; address?: string }>(locationId, "/calendars/events/appointments", {
        method: "POST",
        json: {
          calendarId: cal.id, locationId, contactId: contact.contact.id,
          startTime: slot, endTime: new Date(new Date(slot).getTime() + duration).toISOString(),
          title: "Cita de prueba onboarding", assignedUserId: member.userId, ignoreFreeSlotValidation: true,
        },
      });
      await ghl(locationId, `/calendars/events/${appt.id}`, { method: "DELETE", version: "2021-04-15" })
        .catch((e) => logEvent(locationId, "conferencing", "error", { paso: "borrar_cita", id: appt.id }, e));

      if (appt.address) {
        await db().update(schema.locations).set({ conferencingProvider: p.proveedor })
          .where(eq(schema.locations.locationId, locationId));
        await logEvent(locationId, "conferencing", "ok", { proveedor: p.proveedor });
        return { status: "ok", proveedor: p.proveedor, mensaje: `Conexión exitosa con ${p.proveedor}` };
      }
    } catch (e) {
      await logEvent(locationId, "conferencing", "error", { proveedor: p.proveedor }, e);
      if (e instanceof Error && e.message.includes("horarios libres")) break;
    }
  }

  await setKind(original).catch((e) => logEvent(locationId, "conferencing", "error", { paso: "restaurar" }, e));
  await logEvent(locationId, "conferencing", "skipped", { motivo: "ningun_proveedor" });
  return { status: "pendiente", proveedor: null, mensaje: "No se detectó ningún proveedor de videoconferencia conectado" };
}
