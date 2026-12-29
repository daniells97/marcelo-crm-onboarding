import { after, NextResponse, type NextRequest } from "next/server";
import { getLocationToken } from "@/lib/ghl/tokens";
import { errorResponse } from "@/lib/http";
import { logEvent } from "@/lib/onboarding/events";
import { saveSchema } from "@/lib/onboarding/fields";
import { ensureCalendar } from "@/lib/onboarding/calendar";
import { saveToDb, syncToGhl, uploadLogoIfNeeded } from "@/lib/onboarding/save";

export const dynamic = "force-dynamic";

/** POST /api/onboarding/save  (antes: webhook n8n onboarding-save) */
export async function POST(req: NextRequest) {
  let loc: string | null = null;
  try {
    const raw = (await req.json()) as Record<string, unknown>;
    loc = typeof raw.locationId === "string" ? raw.locationId : null;
    const parsed = saveSchema.parse(raw);

    // Valida que la subcuenta esté activa/autorizada antes de aceptar datos.
    await getLocationToken(parsed.locationId);
    const input = await uploadLogoIfNeeded(parsed);
    await saveToDb(input);

    // La sincronización con GHL corre después de responder (como hacía n8n).
    after(async () => {
      try { await syncToGhl(input); }
      catch (e) { await logEvent(input.locationId, "ghl_sync", "error", undefined, e); }
      // Igual que n8n: al completar el formulario se lanza la rama "calendario" (independiente del sync).
      if (input.formulario_completo) {
        try { await ensureCalendar(input.locationId); }
        catch (e) { await logEvent(input.locationId, "calendar", "error", undefined, e); }
      }
    });

    return NextResponse.json({
      success: true, message: "Datos guardados",
      ...(input.logo !== parsed.logo ? { logoUrl: input.logo } : {}),
    });
  } catch (e) {
    return errorResponse(e, loc);
  }
}
