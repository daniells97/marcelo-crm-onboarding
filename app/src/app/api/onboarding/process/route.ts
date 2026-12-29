import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, LOCATION_ID } from "@/lib/http";
import { ensureCalendar, verifyConferencing } from "@/lib/onboarding/calendar";
import { logEvent } from "@/lib/onboarding/events";
import { verifyFacebook } from "@/lib/onboarding/leadMagnet";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({
  locationId: z.string().regex(LOCATION_ID),
  trigger: z.enum(["calendario", "verificar_calendario", "verificar_redes"]).default("calendario"),
});

/**
 * POST /api/onboarding/process  (antes: webhook n8n onboarding-process)
 * Mismo contrato: { locationId, trigger } y mismas respuestas por rama.
 */
export async function POST(req: NextRequest) {
  let loc: string | null = null;
  try {
    const raw = (await req.json()) as Record<string, unknown>;
    loc = typeof raw.locationId === "string" ? raw.locationId : null;
    const { locationId, trigger } = body.parse(raw);

    if (trigger === "calendario") {
      after(async () => {
        try { await ensureCalendar(locationId); }
        catch (e) { await logEvent(locationId, "calendar", "error", undefined, e); }
      });
      return NextResponse.json({ success: true, message: "Procesando onboarding" });
    }
    if (trigger === "verificar_calendario") {
      return NextResponse.json(await verifyConferencing(locationId));
    }
    return NextResponse.json(await verifyFacebook(locationId, (fn) => after(fn)));
  } catch (e) {
    return errorResponse(e, loc);
  }
}
