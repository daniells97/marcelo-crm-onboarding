import { z } from "zod";

/**
 * Definición única de los campos del onboarding.
 * key = nombre en el formulario/API · cv = nombre del valor personalizado en GHL.
 * (En n8n "load" leía facebook de `onboarding_facebook` y "save" escribía en
 *  `facebook`; aquí ambos usan `facebook`, que es el que tiene datos.)
 */
export const FIELDS = [
  // Paso 1 — Identidad
  { key: "nombre_empresa", cv: "onboarding_nombre_empresa", step: 1 },
  { key: "sector", cv: "onboarding_sector", step: 1 },
  { key: "producto", cv: "onboarding_producto", step: 1 },
  { key: "publico", cv: "onboarding_publico", step: 1 },
  // Paso 2 — Propuesta de valor
  { key: "problema", cv: "onboarding_problema", step: 2 },
  { key: "resultado", cv: "onboarding_resultado", step: 2 },
  { key: "diferenciador", cv: "onboarding_diferenciador", step: 2 },
  { key: "objecion", cv: "onboarding_objecion", step: 2 },
  { key: "cta", cv: "onboarding_cta", step: 2 },
  // Paso 3 — Voz y marca
  { key: "tono", cv: "onboarding_tono", step: 3 },
  { key: "color_primario", cv: "color primario", step: 3 },
  { key: "color_secundario", cv: "color secundario", step: 3 },
  { key: "logo", cv: "logo", step: 3 },
  // Paso 4 — Contacto
  { key: "email", cv: "onboarding_email", step: 4 },
  { key: "telefono", cv: "onboarding_telefono", step: 4 },
  { key: "sitio_web", cv: "onboarding_sitio_web", step: 4 },
  // Paso 5 — Canales
  { key: "instagram", cv: "instagram", step: 5 },
  { key: "facebook", cv: "facebook", step: 5 },
  { key: "whatsapp", cv: "whatsapp", step: 5 },
  { key: "meet", cv: "meet", step: 5 },
  // Paso 6 — Calendario
  { key: "cal_nombre", cv: "onboarding_cal_nombre", step: 6 },
  { key: "cal_duracion", cv: "onboarding_cal_duracion", step: 6 },
  { key: "cal_reunion", cv: "onboarding_cal_reunion", step: 6 },
  { key: "cal_max_dia", cv: "onboarding_cal_max_dia", step: 6 },
  { key: "cal_gestion", cv: "onboarding_cal_gestion", step: 6 },
  { key: "cal_omitir", cv: "onboarding_cal_omitir", step: 6 },
] as const;

export type FieldKey = (typeof FIELDS)[number]["key"];
export type OnboardingData = Partial<Record<FieldKey, string>>;

export const VALIDATORS = {
  gmail: "validador_correo",
  whatsapp: "validador_whatsapp",
  redes: "validador_redes",
  dominio: "validador_dominio",
} as const;
export type ValidatorKey = keyof typeof VALIDATORS;

export const CAL_ID_CV = "onboarding_cal_id";

const str = z.string().trim().max(5000);
const fieldShape = Object.fromEntries(FIELDS.map((f) => [f.key, str.optional()])) as Record<FieldKey, z.ZodOptional<typeof str>>;

/** Cuerpo de POST /api/onboarding/save (mismo contrato que el webhook de n8n). */
export const saveSchema = z.object({
  locationId: z.string().regex(/^[A-Za-z0-9]{10,40}$/, "locationId inválido"),
  ...fieldShape,
  cal_omitir: z.union([z.boolean(), z.string()]).optional().transform((v) => (v === undefined ? undefined : String(v))),
  // logo: URL existente o data URI base64 (máx. ~5 MB)
  logo: z.string().max(7_000_000).optional(),
  validador_paso: z.enum(Object.keys(VALIDATORS) as [ValidatorKey, ...ValidatorKey[]]).optional(),
  validador_valor: z.string().max(200).optional(),
  formulario_completo: z.union([z.boolean(), z.literal("true"), z.literal("false")]).optional()
    .transform((v) => v === true || v === "true"),
});
export type SaveInput = z.infer<typeof saveSchema>;

// ---- Normalización de valores que n8n comparaba con textos distintos ----

// Valores que acepta GHL en locationConfigurations[].kind.
// (n8n enviaba "googlemeet", "zoom", "teams", "phone": GHL los ignoraba y dejaba "custom".)
const REUNION: Record<string, string> = {
  "google meet": "google_conference", googlemeet: "google_conference", google_conference: "google_conference",
  zoom: "zoom_conference", zoom_conference: "zoom_conference",
  "microsoft teams": "ms_teams_conference", teams: "ms_teams_conference", ms_teams_conference: "ms_teams_conference",
  "llamada telefonica": "outbound_call", "llamada telefónica": "outbound_call", telefono: "outbound_call", phone: "outbound_call", outbound_call: "outbound_call",
  presencial: "physical", physical: "physical", custom: "custom",
};
export const normalizeReunion = (v?: string) => REUNION[(v ?? "").trim().toLowerCase()] ?? "google_conference";

/** "si", "Sí", "Si, sin problema", "true" → true */
export const isYes = (v?: string) => /^(s[ií]|true|yes)\b/i.test((v ?? "").trim());

export const maxPerDay = (v?: string) => (/sin\s*l[ií]mite/i.test(v ?? "") ? 0 : Number.parseInt(v ?? "", 10) || 0);
