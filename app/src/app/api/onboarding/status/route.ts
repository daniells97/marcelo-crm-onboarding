import { desc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { cleanLocationId, LOCATION_ID } from "@/lib/http";
import { latestLeadMagnet } from "@/lib/onboarding/leadMagnet";

export const dynamic = "force-dynamic";

/** GET /api/onboarding/status?loc=  — estado de calendario, videollamada, Facebook y regalo. */
export async function GET(req: NextRequest) {
  const loc = cleanLocationId(req.nextUrl.searchParams.get("loc"));
  if (!loc || !LOCATION_ID.test(loc)) return NextResponse.json({ ok: false }, { status: 400 });
  const [l] = await db().select().from(schema.locations).where(eq(schema.locations.locationId, loc));
  if (!l) return NextResponse.json({ ok: false, estado: "cuenta_no_encontrada" }, { status: 404 });
  const lm = await latestLeadMagnet(loc);
  const [lastCal] = await db().select({ status: schema.onboardingEvents.status, at: schema.onboardingEvents.createdAt })
    .from(schema.onboardingEvents).where(eq(schema.onboardingEvents.locationId, loc))
    .orderBy(desc(schema.onboardingEvents.createdAt)).limit(1);
  return NextResponse.json({
    ok: true,
    calendario: l.calendarId ? { id: l.calendarId } : null,
    videollamada: l.conferencingProvider,
    facebook: l.facebookPage ? { pagina: l.facebookPage.name, logo: l.facebookPage.picture ?? "" } : null,
    regalo: lm ? { estado: lm.status, pdf: lm.pdfUrl, actualizado: lm.updatedAt } : null,
    ultimo_evento: lastCal ?? null,
  });
}
