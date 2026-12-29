// Onboarding load — GET /webhook/onboarding-load?loc=<locationId>
const q = $('Webhook').first().json.query || {};
const loc = limpiarLoc(q.loc);

try {
  const token = await tokenSubcuenta(loc);
  const { by, creados } = await asegurarSnapshot(token, loc);
  const g = (n) => valor(by, n);

  let nombre_contacto = '';
  let nombre_cuenta = '';
  try {
    const { location } = await ghl('GET', `/locations/${loc}`, { token });
    nombre_contacto = `${location.firstName || ''} ${location.lastName || ''}`.trim();
    nombre_cuenta = location.name || '';
  } catch (_) { /* el nombre es decorativo: no bloquea */ }

  return [{ json: {
    ok: true,
    location_id: loc,
    // Paso 1 — Identidad (si aún no lo llenó, se propone el nombre de la cuenta)
    nombre_empresa: g('onboarding_nombre_empresa') || nombre_cuenta,
    sector: g('onboarding_sector'),
    producto: g('onboarding_producto'),
    publico: g('onboarding_publico'),
    // Paso 2 — Propuesta de valor
    problema: g('onboarding_problema'),
    resultado: g('onboarding_resultado'),
    diferenciador: g('onboarding_diferenciador'),
    objecion: g('onboarding_objecion'),
    cta: g('onboarding_cta'),
    // Paso 3 — Voz y marca
    tono: g('onboarding_tono'),
    color_primario: g('color primario'),
    color_secundario: g('color secundario'),
    logo: g('logo'),
    // Paso 4 — Contacto
    onboarding_email: g('onboarding_email'),
    telefono: g('onboarding_telefono'),
    sitio_web: g('onboarding_sitio_web'),
    // Paso 5 — Canales (antes se leía "onboarding_facebook" pero se guardaba en "facebook")
    instagram: g('instagram'),
    whatsapp: g('whatsapp'),
    facebook: g('facebook') || g('onboarding_facebook'),
    meet: g('meet'),
    // Paso 6 — Calendario
    cal_nombre: g('onboarding_cal_nombre'),
    cal_duracion: g('onboarding_cal_duracion'),
    cal_reunion: g('onboarding_cal_reunion'),
    cal_max_dia: g('onboarding_cal_max_dia'),
    cal_gestion: g('onboarding_cal_gestion'),
    cal_omitir: g('onboarding_cal_omitir'),
    // Validadores de cada paso
    validador_correo: g('validador_correo'),
    validador_whatsapp: g('validador_whatsapp'),
    validador_redes: g('validador_redes'),
    validador_dominio: g('validador_dominio'),
    nombre_contacto,
    // El formulario cuenta como hecho cuando están todos sus campos obligatorios.
    formulario_completo: ['onboarding_nombre_empresa', 'onboarding_sector', 'onboarding_producto', 'onboarding_publico',
      'onboarding_resultado', 'onboarding_cta', 'onboarding_tono', 'onboarding_email', 'onboarding_telefono']
      .every((n) => g(n) !== ''),
    snapshot_completado: creados,
  } }];
} catch (e) {
  return [{ json: { ...clasificar(e), location_id: loc || null } }];
}
