import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { classifyError } from "@/lib/ghl/errors";

export const LOCATION_ID = /^[A-Za-z0-9]{10,40}$/;

/** Limpia el loc de un enlace copiado con basura alrededor ("Kkvs…8Y," o "**Kkvs…8Y**"). */
export const cleanLocationId = (v?: string | null) => (v ?? "").trim().replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");

/** Error con la misma forma que devolvía n8n ("Clasificar errores"). */
export function errorResponse(err: unknown, locationId: string | null) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { ok: false, estado: "datos_invalidos", mensaje: "Revisa los datos enviados.", issues: err.issues, location_id: locationId },
      { status: 400 },
    );
  }
  console.error("[onboarding]", locationId, err);
  const { estado, mensaje } = classifyError(err);
  const status = estado === "cuenta_no_encontrada" ? 404 : estado === "error_desconocido" ? 502 : 403;
  // n8n respondía 200 siempre; aquí el código HTTP refleja el error y el cuerpo es el mismo.
  return NextResponse.json({ ok: false, estado, mensaje, location_id: locationId }, { status });
}
