import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { getCalendar, listCustomValues, listFacebookPages, updateCustomValue, uploadMedia } from "@/lib/ghl/client";
import { chatJson } from "@/lib/integrations/openai";
import { driveEnabled, uploadToDrive } from "@/lib/integrations/drive";
import { htmlToPdf } from "@/lib/integrations/pdfshift";
import { CAL_ID_CV, type OnboardingData } from "./fields";
import { logEvent } from "./events";
import { renderGift, type GiftContent } from "./giftTemplate";

// Prompt y reglas idénticos al "AI Agent2" de n8n.
const SYSTEM = `Eres un experto en marketing digital y diseño de contenido.
Tu tarea es generar el contenido para una guía de lead magnet de una sola página.
Responde ÚNICAMENTE en JSON válido, sin texto adicional, sin backticks, sin explicaciones.

REGLA CRÍTICA: El campo unsplashId debe ser un ID real y válido de una foto de Unsplash relacionada al rubro del negocio. Ejemplos reales:
- Belleza/spa: 1560066984-138dadb4c035
- Restaurante/comida: 1565299624-958547702185
- Fitness/gym: 1534438327-1c35a87d3d19
- Tecnología: 1518770660439-4636190af475
- Moda: 1445205170230-053b83016050`;

const userPrompt = (d: OnboardingData) => `Genera el contenido completo para una guía de lead magnet de una sola página basada en la siguiente información del negocio:

- Empresa: ${d.nombre_empresa ?? ""}
- Sector: ${d.sector ?? ""}
- Producto/Servicio: ${d.producto ?? ""}
- Cliente ideal: ${d.publico ?? ""}
- Problema que resuelve: ${d.problema ?? ""}
- Resultado que obtiene el cliente: ${d.resultado ?? ""}
- Diferenciador: ${d.diferenciador ?? ""}
- Tono de comunicación: ${d.tono ?? ""}
- Instagram: ${d.instagram ?? ""}

Devuelve exactamente este JSON:
{
  "unsplashId": "ID real de foto Unsplash relacionada al rubro del negocio",
  "titulo": "primera parte del título, máximo 5 palabras",
  "tituloAccento": "parte del título en color de marca, máximo 4 palabras",
  "subtitulo": "descripción breve del contenido de la guía, máximo 15 palabras",
  "tema": "palabra clave del lead magnet en mayúsculas",
  "icono1": "un solo emoji relevante al tip 1",
  "tip1Titulo": "título del tip 1, máximo 6 palabras",
  "tip1Contenido": "contenido del tip 1, máximo 2 líneas",
  "icono2": "un solo emoji relevante al tip 2",
  "tip2Titulo": "título del tip 2, máximo 6 palabras",
  "tip2Contenido": "contenido del tip 2, máximo 2 líneas",
  "icono3": "un solo emoji relevante al tip 3",
  "tip3Titulo": "título del tip 3, máximo 6 palabras",
  "tip3Contenido": "contenido del tip 3, máximo 2 líneas",
  "ctaTitulo": "título llamativo del CTA, máximo 6 palabras",
  "ctaSubtitulo": "subtítulo del CTA, máximo 8 palabras",
  "ctaBoton": "texto del botón, máximo 4 palabras",
  "palabra_clave": "una sola palabra en mayúsculas que active el DM de Instagram",
  "mensaje_bienvenida": "empieza con Hola {{contact.name}}!, máximo 2 líneas, termina con pregunta de sí/no",
  "contenido_regalo": "tip o mini guía relacionada al tema, máximo 4 líneas con emojis"
}`;

const s = z.string().trim().min(1).max(600);
const contentSchema = z.object({
  unsplashId: z.string().trim().max(80), titulo: s, tituloAccento: s, subtitulo: s, tema: s,
  icono1: s, tip1Titulo: s, tip1Contenido: s, icono2: s, tip2Titulo: s, tip2Contenido: s,
  icono3: s, tip3Titulo: s, tip3Contenido: s, ctaTitulo: s, ctaSubtitulo: s, ctaBoton: s,
  palabra_clave: s, mensaje_bienvenida: s, contenido_regalo: s.max(1200),
}) satisfies z.ZodType<GiftContent>;

const FALLBACK_UNSPLASH = "1518770660439-4636190af475";

/** La IA a veces inventa IDs de Unsplash: se verifica y si no existe se usa uno seguro. */
async function validUnsplash(id: string): Promise<string> {
  if (!/^[0-9]{6,}-[0-9a-f]{6,}$/i.test(id)) return FALLBACK_UNSPLASH;
  try {
    const r = await fetch(`https://images.unsplash.com/photo-${id}?w=10`, { method: "HEAD" });
    return r.ok ? id : FALLBACK_UNSPLASH;
  } catch { return FALLBACK_UNSPLASH; }
}

export type FacebookCheck =
  | { status: "ok"; red: "Facebook"; pagina: string; logo: string; regalo: "generando" | "existente" }
  | { status: "pendiente"; red: "Facebook"; mensaje: string };

/**
 * Rama "verificar_redes": si la página de Facebook está conectada, guarda la
 * página y lanza la generación del regalo (en segundo plano vía `runInBackground`).
 */
export async function verifyFacebook(locationId: string, runInBackground: (fn: () => Promise<void>) => void): Promise<FacebookCheck> {
  const pages = await listFacebookPages(locationId);
  // Mismo criterio que n8n (hay una página con nombre); se prefiere la marcada como conectada.
  const page = pages.find((p) => p.isConnected && p.name) ?? pages.find((p) => p.name) ?? null;
  if (!page) {
    await logEvent(locationId, "facebook", "skipped", { motivo: "sin_pagina" });
    // En n8n esta rama no respondía (el formulario quedaba esperando).
    return { status: "pendiente", red: "Facebook", mensaje: "Aún no detectamos tu página de Facebook conectada." };
  }
  await db().update(schema.locations)
    .set({ facebookPage: { id: page.id, name: page.name, picture: page.picture } })
    .where(eq(schema.locations.locationId, locationId));
  await logEvent(locationId, "facebook", "ok", { pagina: page.name, isConnected: page.isConnected ?? null });

  // Un regalo por subcuenta: no se regenera si ya hay uno listo o en curso (evita costo de IA repetido).
  const [current] = await db().select({ id: schema.leadMagnets.id }).from(schema.leadMagnets)
    .where(and(
      eq(schema.leadMagnets.locationId, locationId),
      inArray(schema.leadMagnets.status, ["done", "running", "pending"]),
      gt(schema.leadMagnets.updatedAt, new Date(Date.now() - 30 * 60_000)),
    )).limit(1);
  const [done] = await db().select({ id: schema.leadMagnets.id }).from(schema.leadMagnets)
    .where(and(eq(schema.leadMagnets.locationId, locationId), eq(schema.leadMagnets.status, "done"))).limit(1);

  let regalo: "generando" | "existente" = "existente";
  if (!current && !done) {
    const [lm] = await db().insert(schema.leadMagnets).values({ locationId, status: "pending" }).returning({ id: schema.leadMagnets.id });
    regalo = "generando";
    runInBackground(() => generateLeadMagnet(locationId, lm!.id));
  }
  return { status: "ok", red: "Facebook", pagina: page.name, logo: page.picture ?? "", regalo };
}

export async function generateLeadMagnet(locationId: string, leadMagnetId: number): Promise<void> {
  const set = (v: Partial<typeof schema.leadMagnets.$inferInsert>) =>
    db().update(schema.leadMagnets).set(v).where(eq(schema.leadMagnets.id, leadMagnetId));
  try {
    await set({ status: "running" });
    const [row] = await db().select().from(schema.onboardingResponses).where(eq(schema.onboardingResponses.locationId, locationId));
    const d = (row?.data ?? {}) as OnboardingData;

    const content = contentSchema.parse(await chatJson(SYSTEM, userPrompt(d)));
    const cvs = await listCustomValues(locationId);
    const calId = cvs.find((v) => v.name === CAL_ID_CV)?.value;
    const cal = calId ? await getCalendar(locationId, calId).catch(() => null) : null;
    // En n8n el link quedaba en "#" porque el calendario se creaba en otra ejecución.
    const calendarioUrl = cal?.widgetSlug ? `https://link.msgsndr.com/widget/booking/${cal.widgetSlug}` : "#";

    const html = renderGift(content, {
      nombre_empresa: d.nombre_empresa ?? "", logo: d.logo ?? "",
      color_primario: d.color_primario || "#039be5", color_secundario: d.color_secundario || "#00ccff",
      instagram: d.instagram ?? "",
    }, { calendarioUrl, unsplashId: await validUnsplash(content.unsplashId) });
    await set({ content, html });

    const pdf = await htmlToPdf(html);
    const fileName = `LM Contenido regalo - ${content.titulo}-${content.tema}.pdf`.replace(/[\\/:*?"<>|]/g, "");
    const pdfUrl = await uploadMedia(locationId, new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), fileName);

    let driveFileId: string | undefined;
    if (driveEnabled()) {
      try { driveFileId = (await uploadToDrive(d.nombre_empresa || locationId, fileName, pdf)).fileId; }
      catch (e) { await logEvent(locationId, "lead_magnet_drive", "error", undefined, e); }
    }

    // Igual que n8n: palabra_clave fija "MARCELO"; textos de la IA.
    const byName = new Map(cvs.map((v) => [v.name, v]));
    for (const [name, value] of [["palabra_clave", "MARCELO"], ["contenido_regalo", content.contenido_regalo], ["mensaje_bienvenida", content.mensaje_bienvenida]] as const) {
      const cv = byName.get(name);
      if (cv) await updateCustomValue(locationId, cv, value);
      else await logEvent(locationId, "lead_magnet", "skipped", { campo: name, motivo: "no_existe_en_ghl" });
    }

    await set({ status: "done", pdfUrl, driveFileId: driveFileId ?? null, error: null });
    await logEvent(locationId, "lead_magnet", "ok", { leadMagnetId, pdfUrl, drive: Boolean(driveFileId) });
  } catch (e) {
    await set({ status: "error", error: e instanceof Error ? e.message : String(e) });
    await logEvent(locationId, "lead_magnet", "error", { leadMagnetId }, e);
  }
}

export async function latestLeadMagnet(locationId: string) {
  const [lm] = await db().select().from(schema.leadMagnets)
    .where(eq(schema.leadMagnets.locationId, locationId)).orderBy(desc(schema.leadMagnets.createdAt)).limit(1);
  return lm ?? null;
}
