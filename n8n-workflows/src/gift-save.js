// Regalo (3/3) — guarda en GHL los textos para el DM de Instagram.
const p = $('Procesar').first().json;
const c = $('Armar guía').first().json.contenido;
const pdf = $('Subir PDF').first().json;
const valores = [
  ['palabra_clave', 'MARCELO'],
  ['contenido_regalo', String(c.contenido_regalo).trim()],
  ['mensaje_bienvenida', String(c.mensaje_bienvenida).trim()],
];
const errores = [];
for (const [name, value] of valores) {
  try {
    await ghl('PUT', `/locations/${p.loc}/customValues/${p.ids[name]}`, { token: p.token, body: { name, value } });
  } catch (e) { errores.push(`${name}: ${e.message}`); }
}
if (errores.length) throw new Error(`No se guardó el regalo: ${errores.join(' | ')}`);
return [{ json: { ok: true, pdf: pdf.url || null } }];
