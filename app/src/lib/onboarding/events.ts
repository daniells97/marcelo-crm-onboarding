import { db, schema } from "@/db";
import { GhlError } from "@/lib/ghl/errors";

type Status = "ok" | "error" | "skipped";

export async function logEvent(
  locationId: string, type: string, status: Status,
  detail?: Record<string, unknown>, error?: unknown,
) {
  try {
    await db().insert(schema.onboardingEvents).values({
      locationId, type, status, detail,
      error: error === undefined ? null
        : error instanceof GhlError ? `${error.message} ${JSON.stringify(error.body).slice(0, 800)}`
        : error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
  } catch (e) {
    // El log nunca debe tumbar el flujo principal.
    console.error("[events] no se pudo registrar", type, e);
  }
}
