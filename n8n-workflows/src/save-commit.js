// onboarding-save (2/2) — escribe en GHL solo lo que cambió y responde de verdad.
const p = $('Preparar guardado').first().json;
if (!p.ok) {
  const { token: _t, ...err } = p;
  return [{ json: err }];
}

const updates = [...p.updates];
const avisos = [];
let logoUrl = null;
if (p.logoNuevo) {
  const subida = $('Subir logo').isExecuted ? $('Subir logo').first().json : null;
  if (subida && subida.url) {
    logoUrl = subida.url;
    updates.push({ id: p.logoId, name: 'logo', value: logoUrl });
  } else {
    avisos.push('No pudimos subir el logo. Inténtalo con otra imagen (PNG o JPG).');
  }
}

const fallidos = [];
for (const u of updates) {
  try {
    await ghl('PUT', `/locations/${p.loc}/customValues/${u.id}`, { token: p.token, body: { name: u.name, value: u.value } });
  } catch (e) {
    fallidos.push(u.name);
  }
}

if (updates.length && fallidos.length === updates.length) {
  return [{ json: { ok: false, estado: 'error_desconocido', mensaje: 'No pudimos guardar tus datos. Inténtalo de nuevo en unos segundos.', loc: p.loc } }];
}
if (fallidos.length) avisos.push(`No se guardaron: ${fallidos.join(', ')}`);

return [{ json: {
  ok: true, success: true, loc: p.loc,
  guardados: updates.length - fallidos.length,
  logoUrl, avisos,
  // Para el nodo que crea el calendario (no se envía al portal: lo filtra la respuesta).
  crear_calendario: p.formulario_completo && !p.cal_omitir,
} }];
