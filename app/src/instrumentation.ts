/**
 * Tarea programada en el propio proceso: cada 15 min revisa si el token de
 * agencia de GHL está por vencer y lo renueva (dura 24 h).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { refreshAgencyTokenIfDue } = await import("./lib/ghl/tokens");

  const tick = async () => {
    try {
      const r = await refreshAgencyTokenIfDue();
      if (r !== "vigente") console.log(`[cron] token de agencia: ${r}`);
    } catch (e) {
      console.error("[cron] fallo renovando token de agencia", e);
    }
  };
  setTimeout(tick, 10_000);
  setInterval(tick, 15 * 60_000).unref();
}
