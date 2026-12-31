// ─── Bienvenida SaaS · 3. Guardar el enlace del onboarding en el contacto del cliente ───
const ev = $('Validar plan').first().json;
const ROCK = 'mk1aElXERATdubi5dGdT';                // "Rock & Growth": donde vive el contacto del comprador
const DIMETRICS = 'KkvsKZH4ScjWxatKPo8Y';           // subcuenta de pruebas
const AVISO_GHL = 'https://services.leadconnectorhq.com/hooks/mk1aElXERATdubi5dGdT/webhook-trigger/35f45f9d-da36-4ff9-8e85-12f9ef25c2cc';
const CAMPO = 'contact.onboardinglink';
const PORTAL = 'https://onboarding.marcelocrm.com/?loc=';

// Subcuenta creada por HighLevel para esta suscripción (con reintentos en el nodo anterior).
const encontrada = (($('Buscar subcuenta').first().json || {}).data || [])[0] || '';
const loc = limpiarLoc(encontrada || (ev.prueba ? ev.altId : ''));
if (!LOC_RE.test(loc)) throw new Error(`HighLevel no devolvió la subcuenta de la suscripción ${ev.subscriptionId} (cliente ${ev.customerId}) tras varios intentos`);

// Estado del snapshot del plan en la subcuenta nueva.
const crudo = $('Estado snapshot').first().json || {};
const st = crudo.data && !Array.isArray(crudo.data) ? crudo.data : crudo;   // HighLevel lo anida en data
const estadoSnap = !ev.plan.snapshotId ? 'sin_snapshot_en_plan' : (st.status || (Array.isArray(crudo.data) && !crudo.data.length ? 'no_cargado' : 'desconocido'));

const destino = ev.prueba ? DIMETRICS : ROCK;
const token = await tokenSubcuenta(destino);
let contacto;
try { contacto = (await ghl('GET', `/contacts/${ev.contactId}`, { token })).contact; }
catch (e) { if (e.status === 400 || e.status === 404) throw new Error(`El contacto ${ev.contactId} no existe en ${ev.prueba ? 'DIMETRICS' : 'Rock & Growth'}`); throw e; }

const campos = (await ghl('GET', `/locations/${destino}/customFields`, { token, query: { model: 'contact' } })).customFields || [];
const campo = campos.find((f) => f.fieldKey === CAMPO);
if (!campo) throw new Error(`Falta el campo ${CAMPO} en ${ev.prueba ? 'DIMETRICS' : 'Rock & Growth'}`);

const enlace = PORTAL + loc;
const actual = ((contacto.customFields || []).find((f) => f.id === campo.id) || {}).value || '';
const repetido = actual === enlace;   // Stripe reintenta eventos: no avisar dos veces.
if (!repetido) await ghl('PUT', `/contacts/${ev.contactId}`, { token, body: { customFields: [{ id: campo.id, field_value: enlace }] } });

let avisoGhl = 'omitido';
if (!repetido && !ev.prueba) {
  // Un solo camino hacia el cliente: el disparador de webhook entrante de Rock & Growth.
  await helpers.httpRequest({ method: 'POST', url: AVISO_GHL, json: true, body: {
    contact_id: ev.contactId, email: contacto.email || '', onboarding_link: enlace, location_id: loc,
    plan: ev.plan.nombre, empresa: ev.empresa, snapshot: estadoSnap,
  } });
  avisoGhl = 'enviado';
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const faltaSnap = estadoSnap !== 'completed' && !repetido;
return [{ json: {
  ok: true, prueba: ev.prueba, loc, contactId: ev.contactId, enlace, plan: ev.plan.nombre,
  snapshot: estadoSnap, repetido, avisoGhl,
  aviso: faltaSnap ? {
    asunto: `${ev.prueba ? '[PRUEBA] ' : ''}Cuenta nueva sin snapshot: ${ev.empresa || contacto.email || loc}`,
    html: `<p>Se creó una subcuenta del plan <b>${esc(ev.plan.nombre)}</b> pero el snapshot de Marcelo CRM no está cargado (<code>${esc(estadoSnap)}</code>).</p>
<p>Hasta que lo cargues, el cliente verá “Activar mi cuenta” en el portal.</p>
<table cellpadding="6" style="border-collapse:collapse"><tr><td><b>Empresa</b></td><td>${esc(ev.empresa)}</td></tr>
<tr><td><b>Correo</b></td><td>${esc(contacto.email)}</td></tr><tr><td><b>Subcuenta</b></td><td><code>${esc(loc)}</code></td></tr></table>
<p><a href="https://app.marcelocrm.com/v2/location/${esc(loc)}/dashboard">Abrir la subcuenta</a> · Agencia → Subcuentas → ⋮ → Manage Client → Actions → Load Snapshot.</p>
<p>Para que no vuelva a pasar: SaaS Configurator → plan “${esc(ev.plan.nombre)}” → Snapshot.</p>`,
  } : null,
} }];
