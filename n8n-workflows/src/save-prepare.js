// onboarding-save (1/2) — valida, asegura el snapshot y calcula qué cambió.
const b = $('Webhook').first().json.body || {};
const loc = limpiarLoc(b.locationId);

// Campo del portal → valor personalizado de GHL
const MAPA = {
  nombre_empresa: 'onboarding_nombre_empresa', sector: 'onboarding_sector', producto: 'onboarding_producto', publico: 'onboarding_publico',
  problema: 'onboarding_problema', resultado: 'onboarding_resultado', diferenciador: 'onboarding_diferenciador',
  objecion: 'onboarding_objecion', cta: 'onboarding_cta',
  tono: 'onboarding_tono', color_primario: 'color primario', color_secundario: 'color secundario',
  email: 'onboarding_email', telefono: 'onboarding_telefono', sitio_web: 'onboarding_sitio_web',
  instagram: 'instagram', facebook: 'facebook', whatsapp: 'whatsapp', meet: 'meet',
  cal_nombre: 'onboarding_cal_nombre', cal_duracion: 'onboarding_cal_duracion', cal_reunion: 'onboarding_cal_reunion',
  cal_max_dia: 'onboarding_cal_max_dia', cal_gestion: 'onboarding_cal_gestion', cal_omitir: 'onboarding_cal_omitir',
};
const VALIDADORES = { gmail: 'validador_correo', whatsapp: 'validador_whatsapp', redes: 'validador_redes', dominio: 'validador_dominio' };
const DATA_URI = /^data:(image\/(png|jpe?g|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/;

try {
  const token = await tokenSubcuenta(loc);
  const { by } = await asegurarSnapshot(token, loc);
  const updates = [];
  const cambiar = (name, v) => {
    const nuevo = String(v).trim().slice(0, 5000);
    // Vacío = no se toca (protege lo ya guardado si el portal manda un borrador incompleto).
    if (nuevo === '' || nuevo === valor(by, name)) return;
    updates.push({ id: by[name].id, name, value: nuevo });
  };

  for (const [campo, cv] of Object.entries(MAPA)) {
    if (b[campo] === undefined || b[campo] === null) continue;
    cambiar(cv, typeof b[campo] === 'boolean' ? String(b[campo]) : b[campo]);
  }
  if (b.validador_paso && VALIDADORES[b.validador_paso] && ['si', 'no'].includes(b.validador_valor)) {
    cambiar(VALIDADORES[b.validador_paso], b.validador_valor);
  }

  // Logo: base64 → se sube a Medios en el nodo siguiente; URL → se guarda tal cual.
  let binary;
  const logo = String(b.logo || '').trim();
  const m = logo.match(DATA_URI);
  if (m) {
    const buf = Buffer.from(m[3].replace(/\s/g, ''), 'base64');
    if (buf.length > 5 * 1024 * 1024) throw new Fallo('datos_invalidos', 'El logo pesa más de 5 MB. Sube una imagen más liviana.');
    const ext = m[2].replace('svg+xml', 'svg').replace('jpeg', 'jpg');
    binary = { logo: await helpers.prepareBinaryData(buf, `logo_${loc}.${ext}`, m[1]) };
  } else if (/^https?:\/\//.test(logo)) {
    cambiar('logo', logo);
  }

  const out = {
    ok: true, loc, token, updates,
    logoNuevo: Boolean(binary), logoId: by.logo.id,
    formulario_completo: b.formulario_completo === true || b.formulario_completo === 'true',
    cal_omitir: esSi(b.cal_omitir),
  };
  return [binary ? { json: out, binary } : { json: out }];
} catch (e) {
  return [{ json: { ...clasificar(e), loc } }];
}
