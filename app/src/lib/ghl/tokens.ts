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
    await storeAgencyTokens({ ...t, refresh_token: t.refresh_token ?? decrypt(row.refreshToken) });
    return t.access_token;
  })().finally(() => { refreshing = null; });
  return refreshing;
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
