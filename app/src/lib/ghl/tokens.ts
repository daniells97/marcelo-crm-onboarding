import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { GhlError } from "./errors";

export const GHL_BASE = "https://services.leadconnectorhq.com";
const SKEW_MS = 5 * 60_000; // renovar 5 min antes de vencer

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

async function postForm(path: string, body: Record<string, string>, bearer?: string): Promise<TokenResponse> {
  const res = await fetch(GHL_BASE + path, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      Version: "2021-07-28",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new GhlError(`GHL ${path} ${res.status}`, res.status, json, path);
  return json as TokenResponse;
}

/** Guarda un par de tokens de agencia (p. ej. tras importar o reconectar). */
export async function storeAgencyTokens(t: TokenResponse & { refresh_token: string }) {
  const { GHL_COMPANY_ID } = env();
  const row = {
    companyId: GHL_COMPANY_ID,
    accessToken: encrypt(t.access_token),
    refreshToken: encrypt(t.refresh_token),
    expiresAt: new Date(Date.now() + t.expires_in * 1000),
  };
  await db().insert(schema.ghlAgencyTokens).values(row)
    .onConflictDoUpdate({ target: schema.ghlAgencyTokens.companyId, set: row });
}

// Evita dos refresh simultáneos en el mismo proceso: GHL rota el refresh token
// y el segundo intento fallaría con invalid_grant.
let refreshing: Promise<string> | null = null;

export async function refreshAgencyToken(): Promise<string> {
  refreshing ??= (async () => {
    const e = env();
    const [row] = await db().select().from(schema.ghlAgencyTokens)
      .where(eq(schema.ghlAgencyTokens.companyId, e.GHL_COMPANY_ID));
    if (!row) throw new Error("No hay token de agencia guardado: importar o reconectar la app OAuth");
    const t = await postForm("/oauth/token", {
      client_id: e.GHL_CLIENT_ID,
      client_secret: e.GHL_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: decrypt(row.refreshToken),
      user_type: "Company",
    });
    const refresh_token = t.refresh_token ?? decrypt(row.refreshToken);
    await storeAgencyTokens({ ...t, refresh_token });
    if (e.GHL_MIRROR_TO_N8N) await mirrorToN8n(t.access_token, refresh_token);
    return t.access_token;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/** Copia el token renovado a la Data Table "Accesos" de n8n (convivencia). */
async function mirrorToN8n(access_token: string, refresh_token: string) {
  const e = env();
  try {
    const res = await fetch(`${e.N8N_BASE_URL}/api/v1/data-tables/${e.N8N_ACCESOS_TABLE_ID}/rows/update`, {
      method: "PATCH",
      headers: { "X-N8N-API-KEY": e.N8N_API_KEY ?? "", "Content-Type": "application/json" },
      body: JSON.stringify({
        filter: { filters: [{ columnName: "id", condition: "eq", value: 1 }] },
        data: { access_token, refresh_token },
      }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`n8n ${res.status} ${await res.text()}`);
  } catch (err) {
    // No es fatal: el token ya quedó guardado en nuestra BD.
    console.error("[tokens] no se pudo copiar el token a n8n Accesos", err);
  }
}

/** Renueva el token de agencia si vence dentro del margen configurado. */
export async function refreshAgencyTokenIfDue(): Promise<"renovado" | "vigente" | "sin_token"> {
  const e = env();
  if (e.GHL_TOKEN_SOURCE !== "db") return "vigente";
  const [row] = await db().select({ expiresAt: schema.ghlAgencyTokens.expiresAt }).from(schema.ghlAgencyTokens)
    .where(eq(schema.ghlAgencyTokens.companyId, e.GHL_COMPANY_ID));
  if (!row) return "sin_token";
  if (row.expiresAt.getTime() - e.GHL_REFRESH_MARGIN_MIN * 60_000 > Date.now()) return "vigente";
  await refreshAgencyToken();
  return "renovado";
}

async function agencyTokenFromN8n(): Promise<string> {
  const e = env();
  if (!e.N8N_API_KEY || !e.N8N_BASE_URL) throw new Error("GHL_TOKEN_SOURCE=n8n requiere N8N_API_KEY y N8N_BASE_URL");
  const res = await fetch(`${e.N8N_BASE_URL}/api/v1/data-tables/${e.N8N_ACCESOS_TABLE_ID}/rows?limit=1`, {
    headers: { "X-N8N-API-KEY": e.N8N_API_KEY },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`n8n Accesos ${res.status}`);
  const json = (await res.json()) as { data?: { access_token?: string }[] };
  const token = json.data?.[0]?.access_token;
  if (!token) throw new Error("La Data Table Accesos no tiene access_token");
  return token;
}

export async function getAgencyToken(): Promise<string> {
  const e = env();
  if (e.GHL_TOKEN_SOURCE === "n8n") return agencyTokenFromN8n();
  const [row] = await db().select().from(schema.ghlAgencyTokens)
    .where(eq(schema.ghlAgencyTokens.companyId, e.GHL_COMPANY_ID));
  if (!row) throw new Error("No hay token de agencia guardado: importar o reconectar la app OAuth");
  if (row.expiresAt.getTime() - SKEW_MS > Date.now()) return decrypt(row.accessToken);
  return refreshAgencyToken();
}

/** Token de una subcuenta, con cache en BD. */
export async function getLocationToken(locationId: string, { force = false } = {}): Promise<string> {
  if (!force) {
    const [row] = await db().select().from(schema.ghlLocationTokens)
      .where(eq(schema.ghlLocationTokens.locationId, locationId));
    if (row && row.expiresAt.getTime() - SKEW_MS > Date.now()) return decrypt(row.accessToken);
  }
  const t = await postForm(
    "/oauth/locationToken",
    { companyId: env().GHL_COMPANY_ID, locationId },
    await getAgencyToken(),
  );
  const values = {
    locationId,
    accessToken: encrypt(t.access_token),
    expiresAt: new Date(Date.now() + t.expires_in * 1000),
  };
  await db().insert(schema.ghlLocationTokens).values(values)
    .onConflictDoUpdate({ target: schema.ghlLocationTokens.locationId, set: values });
  return t.access_token;
}
