import { env } from "@/lib/env";
import { GhlError } from "./errors";
import { GHL_BASE, getLocationToken } from "./tokens";

type Opts = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  query?: Record<string, string | undefined>;
  json?: unknown;
  form?: FormData;
  version?: string;
};

/** Llamada autenticada a la API de GHL en nombre de una subcuenta. */
export async function ghl<T = unknown>(locationId: string, path: string, o: Opts = {}): Promise<T> {
  const url = new URL(GHL_BASE + path);
  for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined) url.searchParams.set(k, v);

  const send = async (token: string) =>
    fetch(url, {
      method: o.method ?? "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        Version: o.version ?? "2021-07-28",
        ...(o.json !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: o.form ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined),
      cache: "no-store",
    });

  let res = await send(await getLocationToken(locationId));
  if (res.status === 401) res = await send(await getLocationToken(locationId, { force: true }));

  const text = await res.text();
  const body = text ? safeJson(text) : null;
  if (!res.ok) throw new GhlError(`GHL ${o.method ?? "GET"} ${path} → ${res.status}`, res.status, body, path);
  return body as T;
}

const safeJson = (t: string) => { try { return JSON.parse(t); } catch { return t; } };

// ---- Operaciones usadas por el onboarding ----

export type CustomValue = { id: string; name: string; value: string; fieldKey?: string };

export async function listCustomValues(locationId: string): Promise<CustomValue[]> {
  const r = await ghl<{ customValues: CustomValue[] }>(locationId, `/locations/${locationId}/customValues`);
  return r.customValues ?? [];
}

export function updateCustomValue(locationId: string, cv: Pick<CustomValue, "id" | "name">, value: string) {
  return ghl(locationId, `/locations/${locationId}/customValues/${cv.id}`, {
    method: "PUT",
    json: { name: cv.name, value },
  });
}

export type GhlLocation = {
  id: string; name?: string; firstName?: string; lastName?: string; email?: string; website?: string;
};

export async function getLocation(locationId: string): Promise<GhlLocation> {
  const r = await ghl<{ location: GhlLocation }>(locationId, `/locations/${locationId}`);
  return r.location;
}

/** PUT /locations/:id requiere locations.write, que la app OAuth no tiene: se usa el PIT. */
export async function updateLocationBusiness(locationId: string, body: Record<string, unknown>) {
  const pit = env().GHL_LOCATIONS_PIT;
  if (!pit) throw new Error("Falta GHL_LOCATIONS_PIT para actualizar los datos del negocio");
  const res = await fetch(`${GHL_BASE}/locations/${locationId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${pit}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new GhlError(`GHL PUT /locations/${locationId} → ${res.status}`, res.status, json, "/locations");
  return json;
}

/** Sube un archivo a Medios de la subcuenta y devuelve la URL pública. */
export async function uploadMedia(locationId: string, file: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.set("hosted", "false");
  form.set("file", file, filename);
  const r = await ghl<{ fileId?: string; url?: string }>(locationId, "/medias/upload-file", {
    method: "POST", form, version: "2023-02-21",
  });
  if (!r.url) throw new Error("GHL no devolvió la URL del archivo subido");
  return r.url;
}

export type FacebookPage = { id: string; name: string; picture?: string; isConnected?: boolean };

export async function listFacebookPages(locationId: string): Promise<FacebookPage[]> {
  // En n8n este locationId estaba fijo (DIMETRICS); aquí se usa el de la subcuenta.
  const r = await ghl<FacebookPage[] | { pages?: FacebookPage[] }>(
    locationId, "/ad-publishing/facebook/pages", { query: { locationId, fetchExisting: "true" }, version: "2023-02-21" },
  );
  return Array.isArray(r) ? r : r.pages ?? [];
}

// ---- Calendarios ----

export type Calendar = {
  id: string; name: string; widgetSlug?: string; slotDuration?: number;
  teamMembers?: { userId: string; priority?: number; isPrimary?: boolean; locationConfigurations?: { kind: string; location?: string }[] }[];
  locationConfigurations?: { kind: string; location?: string }[];
};

export async function getCalendar(locationId: string, calendarId: string): Promise<Calendar | null> {
  try {
    const r = await ghl<{ calendar: Calendar }>(locationId, `/calendars/${calendarId}`, { version: "2023-02-21" });
    return r.calendar ?? null;
  } catch (e) {
    if (e instanceof Error && "status" in e && (e as { status: number }).status === 404) return null;
    throw e;
  }
}

export async function listUsers(locationId: string) {
  const r = await ghl<{ users: { id: string; email?: string; roles?: { role?: string; type?: string } }[] }>(
    locationId, "/users/search", { query: { locationId, companyId: env().GHL_COMPANY_ID }, version: "2023-02-21" },
  );
  return r.users ?? [];
}

/** Horarios libres de los próximos `days` días, en orden. */
export async function freeSlots(locationId: string, calendarId: string, days = 7): Promise<string[]> {
  const now = Date.now();
  const r = await ghl<Record<string, { slots?: string[] } | string>>(locationId, `/calendars/${calendarId}/free-slots`, {
    query: { startDate: String(now), endDate: String(now + days * 86_400_000) }, version: "2023-02-21",
  });
  return Object.keys(r).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort()
    .flatMap((k) => (typeof r[k] === "object" ? r[k].slots ?? [] : []));
}
