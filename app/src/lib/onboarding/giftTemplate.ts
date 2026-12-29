// Plantilla portada tal cual del nodo "Contenido Regalo" de n8n, con valores escapados.
// Cambios: año dinámico, sin "@@" en Instagram, link real al calendario.

export type GiftContent = {
  unsplashId: string; titulo: string; tituloAccento: string; subtitulo: string; tema: string;
  icono1: string; tip1Titulo: string; tip1Contenido: string;
  icono2: string; tip2Titulo: string; tip2Contenido: string;
  icono3: string; tip3Titulo: string; tip3Contenido: string;
  ctaTitulo: string; ctaSubtitulo: string; ctaBoton: string;
  palabra_clave: string; mensaje_bienvenida: string; contenido_regalo: string;
};

export type GiftBrand = {
  nombre_empresa: string; logo: string; color_primario: string; color_secundario: string; instagram: string;
};

const e = (v: unknown) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function renderGift(c: GiftContent, b: GiftBrand, opts: { calendarioUrl: string; unsplashId: string }): string {
  const { calendarioUrl, unsplashId } = opts;
  const instagram = b.instagram ? `@${b.instagram.replace(/^@+/, "")}` : "";
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=800,height=1000,initial-scale=1"/>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap" rel="stylesheet"/>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 800px; height: 1000px; font-family: 'Poppins', sans-serif; background: #0d0d0d; overflow: hidden; display: flex; flex-direction: column; }
</style>
</head>
<body>
<div style="position:relative;height:280px;overflow:hidden;flex-shrink:0;">
  <img src="https://images.unsplash.com/photo-${e(unsplashId)}?w=800&h=280&fit=crop&crop=center" style="width:100%;height:100%;object-fit:cover;display:block;"/>
  <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0.3) 0%,rgba(13,13,13,0.97) 100%);"></div>
  <div style="position:absolute;inset:0;padding:24px 36px;display:flex;flex-direction:column;justify-content:space-between;">
    <div style="display:flex;align-items:center;justify-content:space-between;">
      <div style="display:flex;align-items:center;gap:12px;">
        <div style="width:44px;height:44px;border-radius:10px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.25);overflow:hidden;display:flex;align-items:center;justify-content:center;">
          <img src="${e(b.logo)}" style="width:38px;height:38px;object-fit:contain;"/>
        </div>
        <div>
          <div style="color:#fff;font-size:15px;font-weight:700;">${e(b.nombre_empresa)}</div>
          <div style="color:rgba(255,255,255,0.4);font-size:10px;letter-spacing:2px;text-transform:uppercase;">Guía Exclusiva</div>
        </div>
      </div>
      <div style="background:${e(b.color_primario)};border-radius:20px;padding:5px 14px;color:#fff;font-size:10px;font-weight:700;letter-spacing:2px;">PREMIUM</div>
    </div>
    <div>
      <div style="display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);border-radius:20px;padding:5px 12px;margin-bottom:14px;">
        <div style="width:5px;height:5px;border-radius:50%;background:${e(b.color_primario)};"></div>
        <span style="color:#fff;font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">${e(c.tema)}</span>
      </div>
      <h1 style="font-size:30px;font-weight:800;color:#fff;line-height:1.2;">${e(c.titulo)}<br><span style="color:${e(b.color_primario)};">${e(c.tituloAccento)}</span></h1>
    </div>
  </div>
</div>

<div style="padding:18px 36px 8px;">
  <p style="color:rgba(255,255,255,0.45);font-size:13px;line-height:1.6;">${e(c.subtitulo)}</p>
</div>

<div style="padding:10px 36px;display:flex;flex-direction:column;gap:10px;flex:1;">

  <div style="display:flex;align-items:center;gap:14px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:16px 20px;position:relative;overflow:hidden;">
    <div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:${e(b.color_primario)};"></div>
    <div style="width:42px;height:42px;background:rgba(255,255,255,0.08);border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">${e(c.icono1)}</div>
    <div style="flex:1;">
      <div style="color:${e(b.color_primario)};font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin-bottom:3px;opacity:0.8;">Clave 01</div>
      <div style="color:#fff;font-size:14px;font-weight:700;margin-bottom:3px;">${e(c.tip1Titulo)}</div>
      <div style="color:rgba(255,255,255,0.4);font-size:12px;line-height:1.4;">${e(c.tip1Contenido)}</div>
    </div>
    <div style="color:rgba(255,255,255,0.05);font-size:28px;font-weight:800;font-family:monospace;">01</div>
  </div>

  <div style="display:flex;align-items:center;gap:14px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:16px 20px;position:relative;overflow:hidden;">
    <div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:${e(b.color_secundario)};"></div>
    <div style="width:42px;height:42px;background:rgba(255,255,255,0.08);border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">${e(c.icono2)}</div>
    <div style="flex:1;">
      <div style="color:${e(b.color_secundario)};font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin-bottom:3px;opacity:0.8;">Clave 02</div>
      <div style="color:#fff;font-size:14px;font-weight:700;margin-bottom:3px;">${e(c.tip2Titulo)}</div>
      <div style="color:rgba(255,255,255,0.4);font-size:12px;line-height:1.4;">${e(c.tip2Contenido)}</div>
    </div>
    <div style="color:rgba(255,255,255,0.05);font-size:28px;font-weight:800;font-family:monospace;">02</div>
  </div>

  <div style="display:flex;align-items:center;gap:14px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:16px 20px;position:relative;overflow:hidden;">
    <div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:#00ccff;"></div>
    <div style="width:42px;height:42px;background:rgba(255,255,255,0.08);border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">${e(c.icono3)}</div>
    <div style="flex:1;">
      <div style="color:#00ccff;font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin-bottom:3px;opacity:0.8;">Clave 03</div>
      <div style="color:#fff;font-size:14px;font-weight:700;margin-bottom:3px;">${e(c.tip3Titulo)}</div>
      <div style="color:rgba(255,255,255,0.4);font-size:12px;line-height:1.4;">${e(c.tip3Contenido)}</div>
    </div>
    <div style="color:rgba(255,255,255,0.05);font-size:28px;font-weight:800;font-family:monospace;">03</div>
  </div>

</div>

<div style="padding:14px 36px 18px;">
  <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:14px;padding:16px 22px;display:flex;align-items:center;justify-content:space-between;">
    <div>
      <div style="color:#fff;font-size:15px;font-weight:700;margin-bottom:2px;">${e(c.ctaTitulo)}</div>
      <div style="color:rgba(255,255,255,0.35);font-size:12px;">${e(c.ctaSubtitulo)}</div>
    </div>
    <a href="${e(calendarioUrl)}" target="_blank" style="background:${e(b.color_primario)};color:#fff;font-size:13px;font-weight:700;padding:10px 22px;border-radius:30px;white-space:nowrap;text-decoration:none;display:inline-block;">${e(c.ctaBoton)} →</a>
  </div>
</div>

<div style="padding:10px 36px;border-top:1px solid rgba(255,255,255,0.05);display:flex;align-items:center;justify-content:space-between;">
  <div style="color:rgba(255,255,255,0.2);font-size:10px;letter-spacing:1px;text-transform:uppercase;">${e(b.nombre_empresa)} © ${new Date().getFullYear()}</div>
  <div style="display:flex;gap:4px;">
    <div style="width:5px;height:5px;border-radius:50%;background:${e(b.color_primario)};"></div>
    <div style="width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,0.12);"></div>
    <div style="width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,0.12);"></div>
  </div>
  <div style="color:rgba(255,255,255,0.2);font-size:10px;">${e(instagram)}</div>
</div>

</body>
</html>`;
}
