import { after, NextResponse, type NextRequest } from "next/server";
import { getLocationToken } from "@/lib/ghl/tokens";
import { errorResponse } from "@/lib/http";
import { logEvent } from "@/lib/onboarding/events";
import { saveSchema } from "@/lib/onboarding/fields";
import { saveToDb, syncToGhl } from "@/lib/onboarding/save";

export const dynamic = "force-dynamic";

/** POST /api/onboarding/save  (antes: webhook n8n onboarding-save) */
export async function POST(req: NextRequest) {
  let loc: string | null = null;
  try {
    const raw = (await req.json()) as Record<string, unknown>;
    loc = typeof raw.locationId === "string" ? raw.locationId : null;
    const input = saveSchema.parse(raw);

    // Valida que la subcuenta esté activa/autorizada antes de aceptar datos.
    await getLocationToken(input.locationId);
    await saveToDb(input);

    // La sincronización con GHL corre después de responder (como hacía n8n).
    after(async () => {
      try {
        await syncToGhl(input);
        if (input.formulario_completo) {
          // TODO(fase 2): crear calendario (rama "calendario" de Onboarding Process).
          await logEvent(input.locationId, "process", "skipped", { motivo: "pendiente de migrar" });
        }
      } catch (e) {
        await logEvent(input.locationId, "ghl_sync", "error", undefined, e);
      }
    });

    return NextResponse.json({ success: true, message: "Datos guardados" });
  } catch (e) {
    return errorResponse(e, loc);
  }
}
