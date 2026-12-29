import { NextResponse, type NextRequest } from "next/server";
import { cleanLocationId, errorResponse, LOCATION_ID } from "@/lib/http";
import { loadOnboarding } from "@/lib/onboarding/load";
import { VALIDATORS } from "@/lib/onboarding/fields";

export const dynamic = "force-dynamic";

/** GET /api/onboarding/load?loc=<locationId>  (antes: webhook n8n onboarding-load) */
export async function GET(req: NextRequest) {
  const loc = cleanLocationId(req.nextUrl.searchParams.get("loc"));
  if (!loc || !LOCATION_ID.test(loc)) {
    return NextResponse.json({ ok: false, estado: "cuenta_no_encontrada", mensaje: "Enlace inválido.", location_id: loc }, { status: 400 });
  }
  try {
    const r = await loadOnboarding(loc);
    const validators = Object.fromEntries(
      Object.entries(VALIDATORS).map(([k, cv]) => [cv, r.validators[k] ?? ""]),
    );
    // Forma plana compatible con el formulario actual (incluye el alias onboarding_email).
    return NextResponse.json({
      ok: true,
      location_id: r.location_id,
      nombre_contacto: r.nombre_contacto,
      completed: r.completed,
      ...r.data,
      onboarding_email: r.data.email ?? "",
      ...validators,
    });
  } catch (e) {
    return errorResponse(e, loc);
  }
}
