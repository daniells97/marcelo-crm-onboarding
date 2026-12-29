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

export function updateLocationBusiness(locationId: string, body: Record<string, unknown>) {
  return ghl(locationId, `/locations/${locationId}`, { method: "PUT", json: body });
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

export async function listFacebookPages(locationId: string): Promise<{ id: string; name: string; picture?: string }[]> {
  // En n8n este locationId estaba fijo (DIMETRICS); aquí se usa el de la subcuenta.
  const r = await ghl<{ pages?: { id: string; name: string; picture?: string }[] }>(
    locationId, "/ad-publishing/facebook/pages", { query: { locationId, fetchExisting: "true" } },
  );
  return r.pages ?? [];
}
