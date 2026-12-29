import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getLocation, listCustomValues } from "@/lib/ghl/client";
import { FIELDS, VALIDATORS, type OnboardingData } from "./fields";
import { logEvent } from "./events";

export type LoadResult = {
  location_id: string;
  nombre_contacto: string;
  data: OnboardingData;
  validators: Record<string, string>;
  completed: boolean;
};

/**
 * Equivale al workflow "Onboarding load": devuelve lo ya diligenciado.
 * Fuente: nuestra BD; si la subcuenta aún no existe aquí, se siembra desde
 * los valores personalizados de GHL (onboardings hechos con n8n).
 */
export async function loadOnboarding(locationId: string): Promise<LoadResult> {
  // Siempre se consulta GHL: valida que la subcuenta esté activa y autorizada.
  const [location, customValues] = await Promise.all([getLocation(locationId), listCustomValues(locationId)]);
  const nombre_contacto = [location.firstName, location.lastName].filter(Boolean).join(" ");

  const d = db();
  await d.insert(schema.locations)
    .values({ locationId, name: location.name ?? null, contactName: nombre_contacto || null })
    .onConflictDoUpdate({
      target: schema.locations.locationId,
      set: { name: location.name ?? null, contactName: nombre_contacto || null },
    });

  let [row] = await d.select().from(schema.onboardingResponses)
    .where(eq(schema.onboardingResponses.locationId, locationId));

  if (!row) {
    const byName = new Map(customValues.map((cv) => [cv.name, cv.value ?? ""]));
    const data: OnboardingData = {};
    for (const f of FIELDS) {
      const v = byName.get(f.cv);
      if (v) data[f.key] = v;
    }
    const validators: Record<string, string> = {};
    for (const [k, cv] of Object.entries(VALIDATORS)) {
      const v = byName.get(cv);
      if (v) validators[k] = v;
    }
    [row] = await d.insert(schema.onboardingResponses)
      .values({ locationId, data, validators })
      .onConflictDoNothing()
      .returning();
    row ??= (await d.select().from(schema.onboardingResponses)
      .where(eq(schema.onboardingResponses.locationId, locationId)))[0]!;
    await logEvent(locationId, "seed_from_ghl", "ok", { fields: Object.keys(data).length });
  }

  await logEvent(locationId, "load", "ok");
  return {
    location_id: locationId,
    nombre_contacto,
    data: row.data as OnboardingData,
    validators: row.validators,
    completed: row.completed,
  };
}
