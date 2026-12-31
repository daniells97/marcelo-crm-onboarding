// ─── Bienvenida SaaS · 1. Leer el evento de Stripe ───
// Stripe envía customer.subscription.created cuando alguien compra un plan de Marcelo CRM.
// HighLevel crea la subcuenta sola (modo SaaS); aquí solo leemos lo que necesitamos.
const b = $input.first().json.body || {};
const PRUEBA = b.prueba === true && $workflow.name.includes('(v2 prueba)');
const tipo = String(b.type || '');
const sub = (b.data && b.data.object) || {};
const meta = sub.metadata || {};
const precios = ((sub.items && sub.items.data) || []).map((i) => i && i.price && i.price.id).filter(Boolean);

const salida = {
  evento: b.id || '', tipo, prueba: PRUEBA,
  customerId: typeof sub.customer === 'string' ? sub.customer : (sub.customer && sub.customer.id) || '',
  subscriptionId: sub.id || '',
  contactId: meta.contactId || '',
  altId: meta.altId || meta.locationId || '',
  empresa: meta.companyName || '',
  precios,
  seguir: true, motivo: '',
};
if (!['customer.subscription.created', 'customer.subscription.updated'].includes(tipo)) { salida.seguir = false; salida.motivo = `evento ignorado: ${tipo || 'sin tipo'}`; }
else if (tipo === 'customer.subscription.updated' && !(b.data.previous_attributes && 'status' in b.data.previous_attributes && sub.status === 'active')) { salida.seguir = false; salida.motivo = 'actualización sin activación'; }
else if (!/^sub_/.test(salida.subscriptionId) || !/^cus_/.test(salida.customerId)) { salida.seguir = false; salida.motivo = 'faltan cliente o suscripción de Stripe'; }
else if (!salida.contactId) { salida.seguir = false; salida.motivo = 'la suscripción no trae contactId (no viene del checkout de HighLevel)'; }
else if (!precios.length) { salida.seguir = false; salida.motivo = 'la suscripción no trae precios'; }
return [{ json: salida }];
