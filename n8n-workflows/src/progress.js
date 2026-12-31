// ─── Avance del onboarding → Rock & Growth ───
// Durante los primeros 10 días tras la bienvenida, copia al contacto del comprador en Rock & Growth
// el avance del portal (5 pasos) en "Onboarding · avance (%)" y, al llegar a 100 %, la etiqueta
// "onboarding completado". Así los flujos de Rock & Growth pueden decidir recordatorios y salidas.
const ROCK = 'mk1aElXERATdubi5dGdT';
const CAMPO_AVANCE = 'contact.onboarding__avance_';
const ETIQUETA = 'onboarding completado';
const LOAD = 'https://n8n.dimetrics.com.co/webhook/onboarding-load?loc=';
const DIAS = 10;
const MODO_PRUEBA = true;                 // solo se escribe en contactos de prueba
const CORREOS_PRUEBA = __CORREOS_PRUEBA__;
const PASOS = [['formulario', (d) => d.completed === true || d.formulario_completo === true],
               ['gmail', (d) => esSi(d.validador_correo)], ['whatsapp', (d) => esSi(d.validador_whatsapp)],
               ['redes', (d) => esSi(d.validador_redes)], ['dominio', (d) => esSi(d.validador_dominio)]];

const PRUEBA = $workflow.name.includes('(v2 prueba)');
const simularPasos = PRUEBA ? (($('Disparador').first().json.body || {}).simularPasos || null) : null;   // solo prueba: ['formulario', ...]
const ahora = Date.now();
const filas = $('Seguimiento').all().map((i) => i.json)
  .filter((f) => f.loc && f.contacto && ahora - Number(f.creado || 0) < DIAS * 864e5);
const vistos = new Set();
let token = null, campoId = null;
const salida = [];
for (const f of filas) {
  if (vistos.has(f.loc + f.contacto)) continue;
  vistos.add(f.loc + f.contacto);
  try {
    if (MODO_PRUEBA && !CORREOS_PRUEBA.includes(String(f.email || '').toLowerCase())) { salida.push({ json: { loc: f.loc, estado: 'omitido_modo_prueba' } }); continue; }
    const d = await helpers.httpRequest({ method: 'GET', url: LOAD + f.loc, json: true });
    if (!d || d.ok !== true) { salida.push({ json: { loc: f.loc, estado: 'portal_no_disponible' } }); continue; }
    const hechos = simularPasos || PASOS.filter(([, ok]) => ok(d)).map(([k]) => k);
    const avance = Math.round(hechos.length / PASOS.length * 100);

    token = token || await tokenSubcuenta(ROCK);
    const c = ((await ghl('GET', `/contacts/${f.contacto}`, { token })) || {}).contact;
    if (!c) { salida.push({ json: { loc: f.loc, estado: 'contacto_no_existe' } }); continue; }
    if (!campoId) {
      const campos = (await ghl('GET', `/locations/${ROCK}/customFields`, { token, query: { model: 'contact' } })).customFields || [];
      campoId = (campos.find((x) => x.fieldKey === CAMPO_AVANCE) || {}).id;
      if (!campoId) throw new Error(`Falta el campo ${CAMPO_AVANCE} en Rock & Growth`);
    }
    const actual = (c.customFields || []).find((x) => x.id === campoId);
    const cambios = [];
    if (!actual || Number(actual.value) !== avance) {
      await ghl('PUT', `/contacts/${c.id}`, { token, body: { customFields: [{ id: campoId, field_value: avance }] } });
      cambios.push('avance');
    }
    if (avance === 100 && !(c.tags || []).includes(ETIQUETA)) {
      await ghl('POST', `/contacts/${c.id}/tags`, { token, body: { tags: [ETIQUETA] } });
      cambios.push('etiqueta');
    }
    salida.push({ json: { loc: f.loc, contacto: c.id, avance, pasos: hechos.join(', '), estado: cambios.length ? 'actualizado: ' + cambios.join('+') : 'sin_cambios' } });
  } catch (e) {
    salida.push({ json: { loc: f.loc, estado: 'error: ' + (e.message || e) } });
  }
}
const errores = salida.filter((x) => String(x.json.estado).startsWith('error'));
if (errores.length && errores.length === salida.length) throw new Error('Avance del onboarding: ' + errores.map((x) => x.json.loc + ' → ' + x.json.estado).join(' | '));
return salida.length ? salida : [{ json: { estado: 'nada' } }];
