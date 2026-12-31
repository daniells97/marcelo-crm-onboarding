// ─── Bienvenida SaaS · 2. ¿El precio pertenece a un plan SaaS de Marcelo CRM? ───
// Se compara contra los planes vivos de la agencia (antes era un único precio fijo).
const ev = $('Leer evento').first().json;
const planes = ($input.first().json.data || []);
const plan = planes.find((p) => (p.prices || []).some((x) => ev.precios.includes(x.stripePriceId || x.priceId || x.id)));
if (!planes.length) throw new Error('No se pudieron leer los planes SaaS de la agencia (¿token SaaS vencido?)');
return [{ json: {
  ...ev,
  seguir: !!plan,
  motivo: plan ? '' : `precio ajeno a Marcelo CRM: ${ev.precios.join(', ')}`,
  plan: plan ? { id: plan.planId, nombre: plan.title, snapshotId: plan.snapshotId || '' } : null,
} }];
