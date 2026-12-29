import { db, schema } from "@/db";

type Status = "ok" | "error" | "skipped";

export async function logEvent(
  locationId: string, type: string, status: Status,
  detail?: Record<string, unknown>, error?: unknown,
) {
  try {
    await db().insert(schema.onboardingEvents).values({
      locationId, type, status, detail,
      error: error === undefined ? null : error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
  } catch (e) {
    // El log nunca debe tumbar el flujo principal.
    console.error("[events] no se pudo registrar", type, e);
  }
}
