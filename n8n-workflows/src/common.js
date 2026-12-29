// ─── Núcleo compartido (se antepone a cada nodo Code al generar los flujos) ───
// No editar en n8n: editar aquí y regenerar con build.py.
const GHL = 'https://services.leadconnectorhq.com';
const COMPANY_ID = '5OQpt7Ptle5fupDC3pRY';
const LOC_RE = /^[A-Za-z0-9]{10,40}$/;
const helpers = this.helpers;

/** Error de negocio con el mismo formato que entiende el portal: { ok:false, estado, mensaje }. */
class Fallo extends Error {
  constructor(estado, mensaje, detalle) { super(mensaje); this.estado = estado; this.detalle = detalle; }
}

const limpiarLoc = (v) => String(v || '').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');

async function ghl(method, path, { token, body, query, form, version = '2021-07-28' } = {}) {
  const opts = {
    method, url: GHL + path, qs: query, returnFullResponse: true, ignoreHttpStatusErrors: true, json: true,
    headers: { Authorization: `Bearer ${token}`, Version: version, Accept: 'application/json' },
  };
  if (form) {
    opts.json = false;
    opts.body = Object.entries(form).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    opts.headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else if (body !== undefined) {
    // El cuerpo viaja como objeto: comillas, saltos de línea y emojis ya no rompen el JSON.
    opts.body = body;
    opts.headers['Content-Type'] = 'application/json';
  }
  const r = await helpers.httpRequest(opts);
  let data = r.body;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { /* texto plano */ } }
  if (r.statusCode >= 400) {
    const e = new Error(`GHL ${method} ${path} → ${r.statusCode}`);
    e.status = r.statusCode; e.body = data;
    throw e;
  }
  return data;
}

function clasificar(e) {
  if (e instanceof Fallo) return { ok: false, estado: e.estado, mensaje: e.message };
  const raw = `${e && e.status} ${JSON.stringify((e && e.body) || '')} ${(e && e.message) || ''}`;
  if (raw.includes('Location is not active'))
    return { ok: false, estado: 'cuenta_inactiva', mensaje: 'Tu cuenta está pausada. Regulariza tu suscripción para continuar con la configuración.' };
  if (/\b(401|403)\b|Unauthorized/i.test(raw))
    return { ok: false, estado: 'sin_autorizacion', mensaje: 'Tu cuenta aún no tiene la integración habilitada. Contáctanos para activarla.' };
  if (/\b(400|404|422)\b.*location|\b404\b|not found/i.test(raw))
    return { ok: false, estado: 'cuenta_no_encontrada', mensaje: 'No encontramos tu cuenta. Verifica que el enlace sea el correcto.' };
  return { ok: false, estado: 'error_desconocido', mensaje: 'No pudimos conectar con tu cuenta. Inténtalo de nuevo en unos minutos o escríbenos por soporte.' };
}

/** Token de la subcuenta a partir del token de agencia guardado en la Data Table "Accesos". */
async function tokenSubcuenta(loc) {
  if (!LOC_RE.test(loc)) throw new Fallo('cuenta_no_encontrada', 'Este enlace está incompleto. Ábrelo desde el botón de tu cuenta de Marcelo CRM.');
  const agencia = $('Accesos').first().json.access_token;
  if (!agencia) throw new Error('La Data Table Accesos no tiene access_token');
  const r = await ghl('POST', '/oauth/locationToken', { token: agencia, form: { companyId: COMPANY_ID, locationId: loc } });
  if (!r || !r.access_token) throw new Error('GHL no devolvió token para la subcuenta');
  return r.access_token;
}

// ─── Filtro del snapshot ───────────────────────────────────────────────────
// Valores personalizados que el snapshot de Marcelo CRM debe traer para que el
// onboarding funcione. Sin snapshot → se bloquea con un aviso claro (antes el
// formulario parecía funcionar pero no guardaba nada). Snapshot de una versión
// anterior (faltan algunos) → se crean automáticamente los que faltan.
const SNAPSHOT = [
  'onboarding_nombre_empresa', 'onboarding_sector', 'onboarding_producto', 'onboarding_publico',
  'onboarding_problema', 'onboarding_resultado', 'onboarding_diferenciador', 'onboarding_objecion', 'onboarding_cta',
  'onboarding_tono', 'color primario', 'color secundario', 'logo',
  'onboarding_email', 'onboarding_telefono', 'onboarding_sitio_web',
  'instagram', 'facebook', 'whatsapp', 'meet',
  'onboarding_cal_nombre', 'onboarding_cal_duracion', 'onboarding_cal_reunion', 'onboarding_cal_max_dia',
  'onboarding_cal_gestion', 'onboarding_cal_omitir', 'onboarding_cal_id',
  'validador_correo', 'validador_whatsapp', 'validador_redes', 'validador_dominio',
  'palabra_clave', 'contenido_regalo', 'mensaje_bienvenida',
];
// Marcadores propios del snapshot: si no hay ninguno, la plantilla no se aplicó.
const MARCADORES = ['onboarding_nombre_empresa', 'onboarding_sector', 'onboarding_cal_nombre', 'validador_correo', 'validador_redes'];

async function asegurarSnapshot(token, loc) {
  const r = await ghl('GET', `/locations/${loc}/customValues`, { token });
  const by = {};
  for (const v of (r && r.customValues) || []) if (!by[v.name]) by[v.name] = v;
  const presentes = MARCADORES.filter((n) => by[n]).length;
  if (presentes < 2) {
    throw new Fallo('snapshot_pendiente',
      'Estamos terminando de configurar tu cuenta. En cuanto quede lista podrás continuar aquí mismo. Si ya pasaron más de 24 horas, escríbenos por soporte.');
  }
  const creados = [];
  for (const name of SNAPSHOT.filter((n) => !by[n])) {
    const c = await ghl('POST', `/locations/${loc}/customValues`, { token, body: { name, value: ' ' } });
    const cv = (c && c.customValue) || c;
    by[name] = { id: cv.id, name, value: '' };
    creados.push(name);
  }
  return { by, creados };
}

const valor = (by, name) => String((by[name] && by[name].value) || '').trim();
const esSi = (v) => /^(s[ií]|true|yes)\b/i.test(String(v || '').trim());
