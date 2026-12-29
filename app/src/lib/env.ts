import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  APP_ENCRYPTION_KEY: z
    .string()
    .regex(/^[A-Za-z0-9+/=]{43,44}$/, "32 bytes en base64"),
  GHL_CLIENT_ID: z.string().min(1),
  GHL_CLIENT_SECRET: z.string().min(1),
  GHL_COMPANY_ID: z.string().min(1),
  GHL_REDIRECT_URI: z.string().url().optional(),
  // "db": la app es dueña del refresh token (destino final).
  // "n8n": solo lee el access token de la Data Table "Accesos" (convivencia).
  GHL_TOKEN_SOURCE: z.enum(["db", "n8n"]).default("db"),
  N8N_API_KEY: z.string().optional(),
  N8N_BASE_URL: z.string().url().optional(),
  N8N_ACCESOS_TABLE_ID: z.string().default("EixKJS9juzT56Xx5"),
  CRON_SECRET: z.string().min(16).optional(),
  // La app OAuth no tiene locations.write: PUT /locations/:id usa un Private Integration Token.
  GHL_LOCATIONS_PIT: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4.1-mini"),
  PDFSHIFT_API_KEY: z.string().optional(),
  PDFSHIFT_BASIC_USER: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  // Mientras n8n siga en uso: copiar cada token renovado a la Data Table "Accesos".
  GHL_MIRROR_TO_N8N: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // Renovar el token de agencia cuando le quede menos de este margen.
  GHL_REFRESH_MARGIN_MIN: z.coerce.number().int().min(5).default(120),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
