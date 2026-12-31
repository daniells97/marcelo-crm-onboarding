// ─── Bienvenida SaaS · 2. ¿El precio pertenece a un plan SaaS de Marcelo CRM? ───
// Se compara contra los planes vivos de la agencia (antes era un único precio fijo).
const ev = $('Leer evento').first().json;
// Fase de prueba: solo el plan "Marcelo CRM 2026". Vaciar la lista para aceptar todos los planes.
const SOLO_PLANES = ['69f638ff3edd7cd94e1ed905'];
const planes = ($input.first().json.data || []);
const plan = planes.find((p) => (p.prices || []).some((x) => ev.precios.includes(x.stripePriceId || x.priceId || x.id)));
if (!planes.length) throw new Error('No se pudieron leer los planes SaaS de la agencia (¿token SaaS vencido?)');
return [{ json: {
  ...ev,
  seguir: !!plan && (!SOLO_PLANES.length || SOLO_PLANES.includes(plan.planId)),
  motivo: !plan ? `precio ajeno a Marcelo CRM: ${ev.precios.join(', ')}`
    : (SOLO_PLANES.length && !SOLO_PLANES.includes(plan.planId) ? `plan "${plan.title}" aún no habilitado (fase de prueba)` : ''),
  plan: plan ? { id: plan.planId, nombre: plan.title, snapshotId: plan.snapshotId || '' } : null,
} }];
