/**
 * ID de la subcuenta, tomado SOLO del enlace (?loc=). Antes había un valor por
 * defecto: cualquier enlace sin ?loc= mostraba los datos de otra subcuenta.
 */
export function getLocationId(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("loc") ?? "";
  const clean = raw.trim().replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
  return /^[A-Za-z0-9]{10,40}$/.test(clean) ? clean : null;
}

/** Enlace interno a una página del portal. */
export const portalPath = (loc: string, page?: string) => (page ? `/${loc}/${page}` : `/${loc}`);

export const CRM_BASE = process.env.NEXT_PUBLIC_CRM_URL || "https://app.marcelocrm.com";
export const SUPPORT_WHATSAPP = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "";
export const supportUrl = SUPPORT_WHATSAPP ? `https://wa.me/${SUPPORT_WHATSAPP.replace(/\D/g, "")}` : "";
export const ASSISTANT_ENABLED = process.env.NEXT_PUBLIC_ASSISTANT_ENABLED === "true";
