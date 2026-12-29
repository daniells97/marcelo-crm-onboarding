// Regalo (2/3) — valida la respuesta de la IA y arma el HTML del PDF.
const p = $('Procesar').first().json;
const raw = $input.first().json;
let c;
try { c = JSON.parse(raw.choices[0].message.content); } catch (_) { throw new Error('La IA no devolvió JSON válido'); }
const CAMPOS = ['titulo', 'tituloAccento', 'subtitulo', 'tema', 'icono1', 'tip1Titulo', 'tip1Contenido', 'icono2', 'tip2Titulo',
  'tip2Contenido', 'icono3', 'tip3Titulo', 'tip3Contenido', 'ctaTitulo', 'ctaSubtitulo', 'ctaBoton', 'palabra_clave',
  'mensaje_bienvenida', 'contenido_regalo'];
const faltan = CAMPOS.filter((k) => !String(c[k] || '').trim());
if (faltan.length) throw new Error(`La IA dejó vacíos: ${faltan.join(', ')}`);

// La IA a veces inventa IDs de Unsplash: se comprueba y si no existe se usa uno seguro.
const FALLBACK = '1518770660439-4636190af475';
let unsplashId = FALLBACK;
if (/^[0-9]{6,}-[0-9a-f]{6,}$/i.test(String(c.unsplashId || ''))) {
  try {
    const r = await this.helpers.httpRequest({ method: 'HEAD', url: `https://images.unsplash.com/photo-${c.unsplashId}?w=10`,
      returnFullResponse: true, ignoreHttpStatusErrors: true });
    if (r.statusCode < 400) unsplashId = c.unsplashId;
  } catch (_) { /* se queda el seguro */ }
}

const html = renderGift(c, p.negocio, { calendarioUrl: p.calendarioUrl || '#', unsplashId });
return [{ json: { html, contenido: c, archivo: `regalo_${p.loc}.pdf` } }];
