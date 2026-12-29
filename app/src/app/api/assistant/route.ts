import { NextResponse } from "next/server";

// El asistente dependía del workflow n8n "Marcelo CRM - Asistente IA", que está apagado.
// Hasta migrarlo, se responde con un mensaje claro en vez de fallar.
export async function POST() {
  return NextResponse.json({ respuesta: "El asistente estará disponible muy pronto. Mientras tanto, puedes gestionar tus leads directamente en tu CRM." });
}
