import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { refreshAgencyTokenIfDue } from "@/lib/ghl/tokens";

export const dynamic = "force-dynamic";

/** POST /api/cron/refresh-token  (Authorization: Bearer <CRON_SECRET>) — disparo manual/externo. */
export async function POST(req: NextRequest) {
  const secret = env().CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, resultado: await refreshAgencyTokenIfDue() });
  } catch (e) {
    console.error("[cron] refresh-token", e);
    return NextResponse.json({ ok: false, error: "refresh_failed" }, { status: 502 });
  }
}
