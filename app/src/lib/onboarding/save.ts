import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  listCustomValues, updateCustomValue, updateLocationBusiness, uploadMedia, type CustomValue,
} from "@/lib/ghl/client";
import { FIELDS, VALIDATORS, type OnboardingData, type SaveInput } from "./fields";
import { logEvent } from "./events";

const DATA_URI = /^data:(image\/(png|jpe?g|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/;

/** Guarda en nuestra BD (rápido, síncrono). Solo sobrescribe los campos enviados no vacíos. */
export async function saveToDb(input: SaveInput) {
  const patch: OnboardingData = {};
  for (const f of FIELDS) {
    const v = input[f.key];
    // El logo en base64 no se guarda en BD: se sube a GHL y se guarda su URL.
    if (v !== undefined && v !== "" && !(f.key === "logo" && v.startsWith("data:"))) patch[f.key] = v;
  }
  const validators = input.validador_paso && input.validador_valor
    ? { [input.validador_paso]: input.validador_valor } : {};

  const d = db();
  await d.insert(schema.locations).values({ locationId: input.locationId }).onConflictDoNothing();
  await d.insert(schema.onboardingResponses)
    .values({
      locationId: input.locationId, data: patch, validators,
      completed: input.formulario_completo, completedAt: input.formulario_completo ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: schema.onboardingResponses.locationId,
      set: {
        data: sql`${schema.onboardingResponses.data} || ${JSON.stringify(patch)}::jsonb`,
        validators: sql`${schema.onboardingResponses.validators} || ${JSON.stringify(validators)}::jsonb`,
        ...(input.formulario_completo ? { completed: true, completedAt: new Date() } : {}),
        updatedAt: new Date(),
      },
    });
  await logEvent(input.locationId, "save", "ok", { fields: Object.keys(patch), completo: input.formulario_completo });
}

/**
 * Si el logo viene en base64 lo sube a Medios de GHL y devuelve el input con la URL.
 * Se hace antes de responder para que el formulario reciba la URL y no reenvíe el archivo.
 */
export async function uploadLogoIfNeeded(input: SaveInput): Promise<SaveInput> {
  const m = input.logo?.match(DATA_URI);
  if (!m) return input;
  const mime = m[1]!;
  const ext = mime.split("/")[1]!.replace("svg+xml", "svg").replace("jpeg", "jpg");
  const blob = new Blob([Buffer.from(m[3]!.replace(/\s/g, ""), "base64")], { type: mime });
  const logoUrl = await uploadMedia(input.locationId, blob, `logo_${input.locationId}.${ext}`);
  await logEvent(input.locationId, "logo_upload", "ok", { logoUrl });
  return { ...input, logo: logoUrl };
}

/** Refleja lo guardado en GHL (valores personalizados, logo y datos del negocio). */
export async function syncToGhl(input: SaveInput): Promise<{ logoUrl?: string }> {
  const loc = input.locationId;
  const cvs = await listCustomValues(loc);
  const byName = new Map<string, CustomValue>(cvs.map((cv) => [cv.name, cv]));
  const results: Record<string, string> = {};

  // 1. El logo ya llega como URL (uploadLogoIfNeeded corre antes de responder).
  const logoUrl = input.logo?.startsWith("http") ? input.logo : undefined;

  // 2. Valores personalizados (solo los enviados y no vacíos, como en n8n).
  const updates: [string, string][] = [];
  for (const f of FIELDS) {
    const v = f.key === "logo" ? logoUrl : input[f.key];
    if (v !== undefined && v !== "") updates.push([f.cv, v]);
  }
  if (input.validador_paso && input.validador_valor) updates.push([VALIDATORS[input.validador_paso], input.validador_valor]);

  for (const [name, value] of updates) {
    const cv = byName.get(name);
    if (!cv) { results[name] = "no_existe_en_ghl"; continue; }
    if (cv.value === value) { results[name] = "sin_cambios"; continue; }
    try { await updateCustomValue(loc, cv, value); results[name] = "ok"; }
    catch (e) { results[name] = "error"; await logEvent(loc, "ghl_custom_value", "error", { name }, e); }
  }

  // 3. Formulario completo → datos del negocio de la subcuenta.
  if (input.formulario_completo) {
    const body: Record<string, unknown> = {};
    if (input.nombre_empresa) body.name = input.nombre_empresa;
    if (input.sitio_web) body.website = input.sitio_web;
    if (input.email) body.email = input.email;
    const logo = logoUrl ?? byName.get("logo")?.value;
    if (logo) body.logoUrl = logo;
    const social: Record<string, string> = {};
    if (input.instagram) social.instagram = input.instagram;
    if (input.facebook) social.facebookUrl = input.facebook;
    if (Object.keys(social).length) body.social = social;
    if (Object.keys(body).length) {
      // n8n tenía el token pit- escrito en el nodo; aquí viene de GHL_LOCATIONS_PIT.
      try { await updateLocationBusiness(loc, body); results.business = "ok"; }
      catch (e) { results.business = "error"; await logEvent(loc, "ghl_business", "error", { campos: Object.keys(body) }, e); }
    }
  }

  const failed = Object.values(results).includes("error");
  await logEvent(loc, "ghl_sync", failed ? "error" : "ok", { results });
  return { logoUrl };
}
