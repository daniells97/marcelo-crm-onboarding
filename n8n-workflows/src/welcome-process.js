// ─── Bienvenida SaaS · 2. Procesar cada subcuenta nueva ───
// Plan SaaS → snapshot listo → comprador en Rock & Growth → enlace del onboarding (una sola vez).
const ROCK = 'mk1aElXERATdubi5dGdT';
const DIMETRICS = 'KkvsKZH4ScjWxatKPo8Y';
// Flujo de Rock & Growth que envía el correo de bienvenida ("Webhook to Email Notification").
// Mientras dure la prueba, ese flujo solo envía a contactos con la etiqueta "prueba bienvenida marcelo crm".
const FLUJO_BIENVENIDA = 'b46d6f7a-19d2-4ddf-a5ac-729aa9313486';
const CAMPO = 'contact.onboardinglink';
const PORTAL = 'https://onboarding.marcelocrm.com/?loc=';
const LOAD = 'https://n8n.dimetrics.com.co/webhook/onboarding-load?loc=';
// Fase de prueba: solo el plan "Marcelo CRM 2026". Vaciar la lista para aceptar todos los planes SaaS.
const SOLO_PLANES = ['69f638ff3edd7cd94e1ed905'];
// MODO PRUEBA: solo se escribe y se llama a Rock & Growth cuando el comprador es un correo de prueba
// (se inyectan desde .env al generar el flujo). Cualquier otra cuenta se registra sin tocar nada.
const MODO_PRUEBA = true;
const CORREOS_PRUEBA = __CORREOS_PRUEBA__;
const ESPERA_MIN = 15;   // HighLevel puede tardar en asignar el plan y cargar el snapshot: se reintenta

const nuevas = $('Detectar nuevas').all().map((i) => i.json).filter((j) => j.accion === 'revisar');
const subs = $('Suscripción SaaS').all().map((i) => (i.json && i.json.data) || {});
const planes = ($('Planes SaaS').first().json.data || []);
if (!planes.length) throw new Error('No se pudieron leer los planes SaaS (¿token SaaS vencido?)');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let tokenDestino = null;
const salida = [];
for (let i = 0; i < nuevas.length; i++) {
  const n = nuevas[i];
  // Solo en la copia de prueba: simular el plan y el estado de la suscripción (sin comprar).
  const s = n.prueba && n.simular ? { ...(subs[i] || {}), saasPlanId: n.simular.planId, subscriptionStatus: n.simular.estado } : (subs[i] || {});
  const reg = (estado, plan, aviso) => salida.push({ json: { registrar: true, loc: n.loc, estado, plan: plan || '', procesado: Date.now(), aviso: aviso || null, prueba: n.prueba } });
  const reintentar = (motivo) => n.edadMin < ESPERA_MIN && !n.prueba ? salida.push({ json: { registrar: false, loc: n.loc, estado: 'reintentar: ' + motivo } }) : null;
  try {
    const plan = planes.find((p) => p.planId === s.saasPlanId);
    if (!plan) { if (reintentar('sin plan SaaS todavía') === null) reg('sin_plan_saas'); continue; }
    if (SOLO_PLANES.length && !SOLO_PLANES.includes(plan.planId) && !n.todosLosPlanes) { reg('plan_no_habilitado', plan.title); continue; }
    if (!['active', 'trialing'].includes(String(s.subscriptionStatus))) {
      if (reintentar('suscripción ' + s.subscriptionStatus) === null) reg('suscripcion_' + (s.subscriptionStatus || 'desconocida'), plan.title); continue;
    }

    // ¿El portal ya puede abrir la cuenta? (misma validación que usa el portal: valores del snapshot)
    const load = await helpers.httpRequest({ method: 'GET', url: LOAD + n.loc, json: true });
    const estadoPortal = load && load.ok ? 'listo' : (load && load.estado) || 'desconocido';
    if (estadoPortal === 'snapshot_pendiente' && reintentar('snapshot cargándose') !== null) continue;

    const correoComprador = String(n.prueba ? n.emailPrueba : n.email).trim().toLowerCase();
    if (MODO_PRUEBA && !CORREOS_PRUEBA.includes(correoComprador)) {
      reg('omitido_modo_prueba', plan.title, { asunto: `[MODO PRUEBA] Cuenta nueva sin enviar: ${n.nombre || n.loc}`,
        html: `<p>Se creó una subcuenta del plan <b>${esc(plan.title)}</b> con un correo que no es de prueba. <b>No se le envió ni escribió nada</b> porque la bienvenida está en modo prueba.</p>
<p>Correo: ${esc(n.email)} · Subcuenta: <code>${esc(n.loc)}</code> · Portal: <code>${esc(estadoPortal)}</code></p>` });
      continue;
    }

    // Comprador en Rock & Growth (por correo; si no, por teléfono).
    const destino = n.prueba && !n.destinoReal ? DIMETRICS : ROCK;   // copia de prueba: DIMETRICS salvo destinoReal
    tokenDestino = tokenDestino || await tokenSubcuenta(destino);
    const buscar = async (q) => ((await ghl('GET', '/contacts/search/duplicate', { token: tokenDestino, query: { locationId: destino, ...q } })) || {}).contact;
    const email = n.prueba ? n.emailPrueba : n.email;
    let contacto = email ? await buscar({ email }) : null;
    if (!contacto && n.telefono && !n.prueba && !MODO_PRUEBA) contacto = await buscar({ number: n.telefono });
    const datos = `<table cellpadding="6" style="border-collapse:collapse"><tr><td><b>Cuenta</b></td><td>${esc(n.nombre)}</td></tr>
<tr><td><b>Correo</b></td><td>${esc(n.email)}</td></tr><tr><td><b>Teléfono</b></td><td>${esc(n.telefono)}</td></tr>
<tr><td><b>Plan</b></td><td>${esc(plan.title)}</td></tr><tr><td><b>Subcuenta</b></td><td><code>${esc(n.loc)}</code></td></tr></table>
<p><a href="https://app.marcelocrm.com/v2/location/${esc(n.loc)}/dashboard">Abrir la subcuenta</a></p>`;
    const pre = n.prueba ? '[PRUEBA] ' : '';
    if (!contacto) {
      reg('sin_contacto', plan.title, { asunto: `${pre}Cuenta nueva: no encontré al comprador en Rock & Growth (${n.nombre || n.loc})`,
        html: `<p>Se creó una subcuenta del plan <b>${esc(plan.title)}</b>, pero no hay un contacto en Rock & Growth con ese correo ni teléfono, así que no se le envió el enlace del onboarding.</p>${datos}
<p>Enlace para enviarle a mano: <a href="${PORTAL}${esc(n.loc)}">${PORTAL}${esc(n.loc)}</a></p>` });
      continue;
    }

    const campos = (await ghl('GET', `/locations/${destino}/customFields`, { token: tokenDestino, query: { model: 'contact' } })).customFields || [];
    const campo = campos.find((f) => f.fieldKey === CAMPO);
    if (!campo) throw new Error(`Falta el campo ${CAMPO} en ${destino === DIMETRICS ? 'DIMETRICS' : 'Rock & Growth'}`);
    const enlace = PORTAL + n.loc;
    await ghl('PUT', `/contacts/${contacto.id}`, { token: tokenDestino, body: { customFields: [{ id: campo.id, field_value: enlace }] } });
    // Mete al comprador en el flujo de bienvenida de Rock & Growth (el correo usa {{contact.onboardinglink}}).
    if (destino === ROCK && (!n.prueba || n.destinoReal) && (!MODO_PRUEBA || CORREOS_PRUEBA.includes(correoComprador)))
      await ghl('POST', `/contacts/${contacto.id}/workflow/${FLUJO_BIENVENIDA}`, { token: tokenDestino, body: {} });

    reg(estadoPortal === 'listo' ? 'enviado' : 'enviado_sin_snapshot', plan.title, estadoPortal === 'listo' ? null : {
      asunto: `${pre}Cuenta nueva sin snapshot: ${n.nombre || n.loc}`,
      html: `<p>Ya le enviamos el enlace del onboarding, pero el portal todavía no puede abrir la cuenta (<code>${esc(estadoPortal)}</code>). El cliente verá “Activar mi cuenta” hasta que cargues el snapshot de Marcelo CRM.</p>${datos}
<p>Agencia → Subcuentas → ⋮ → Manage Client → Actions → Load Snapshot. Para que no vuelva a pasar: SaaS Configurator → plan “${esc(plan.title)}” → Snapshot.</p>` });
    salida[salida.length - 1].json.contactId = contacto.id;
    // El avance del portal se copia a este contacto durante 10 días (flujo "Avance del onboarding").
    if (destino === ROCK) Object.assign(salida[salida.length - 1].json, { seguir: true, contactoEmail: String(contacto.email || email || '').toLowerCase() });
  } catch (e) {
    // Un fallo con una cuenta no detiene las demás; se reintenta en la próxima ronda (sin registrar).
    // Si sigue fallando después de 30 minutos, se registra y se avisa para no reintentar sin fin.
    if (n.edadMin >= 30 && !n.prueba) reg('error', '', { asunto: `Cuenta nueva: no pude enviar el enlace del onboarding (${n.nombre || n.loc})`,
      html: `<p>Error: <code>${esc(e.message || e)}</code></p><p>Subcuenta <code>${esc(n.loc)}</code>. Enlace para enviarle a mano: <a href="${PORTAL}${esc(n.loc)}">${PORTAL}${esc(n.loc)}</a></p>` });
    else salida.push({ json: { registrar: false, loc: n.loc, estado: 'error: ' + (e.message || e), aviso: null } });
  }
}
const errores = salida.filter((x) => String(x.json.estado).startsWith('error'));
if (errores.length && errores.length === nuevas.length) throw new Error('Bienvenida SaaS: ' + errores.map((x) => x.json.loc + ' → ' + x.json.estado).join(' | '));
return salida.length ? salida : [{ json: { registrar: false, estado: 'nada' } }];
