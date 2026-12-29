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
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
