import {
  bigserial, boolean, index, jsonb, pgEnum, pgTable, text, timestamp,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
    .$onUpdate(() => new Date()),
};

/** Token OAuth de la agencia (Company). Cifrado en reposo. */
export const ghlAgencyTokens = pgTable("ghl_agency_tokens", {
  companyId: text("company_id").primaryKey(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps,
});

/** Cache del token de cada subcuenta, derivado del token de agencia. Cifrado. */
export const ghlLocationTokens = pgTable("ghl_location_tokens", {
  locationId: text("location_id").primaryKey(),
  accessToken: text("access_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps,
});

/** Subcuentas que han pasado por el onboarding. */
export const locations = pgTable("locations", {
  locationId: text("location_id").primaryKey(),
  name: text("name"),
  contactName: text("contact_name"),
  ...timestamps,
});

/** Respuestas del formulario: fuente de verdad propia (GHL queda como espejo). */
export const onboardingResponses = pgTable("onboarding_responses", {
  locationId: text("location_id").primaryKey()
    .references(() => locations.locationId, { onDelete: "cascade" }),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  validators: jsonb("validators").$type<Record<string, string>>().notNull().default({}),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  ...timestamps,
});

export const eventStatus = pgEnum("event_status", ["ok", "error", "skipped"]);

/** Historial de todo lo que pasa en un onboarding (auditoría y depuración). */
export const onboardingEvents = pgTable("onboarding_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  locationId: text("location_id").notNull(),
  type: text("type").notNull(), // load | save | ghl_sync | calendar | ...
  status: eventStatus("status").notNull(),
  detail: jsonb("detail").$type<Record<string, unknown>>(),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("onboarding_events_location_idx").on(t.locationId, t.createdAt)]);
