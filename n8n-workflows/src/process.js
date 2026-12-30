// Onboarding process — POST /webhook/onboarding-process  { trigger, locationId }
// trigger: calendario | verificar_calendario | verificar_redes | solicitar_activacion
// Los datos se leen de los valores personalizados de GHL (fuente única), no del cuerpo.
const b = $('Webhook').first().json.body || {};
const loc = limpiarLoc(b.locationId);
const trigger = String(b.trigger || 'calendario');

const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const REUNION = {
  googlemeet: 'google_conference', 'google meet': 'google_conference', meet: 'google_conference',
  zoom: 'zoom_conference', teams: 'ms_teams_conference', 'microsoft teams': 'ms_teams_conference',
  telefono: 'outbound_call', 'llamada telefonica': 'outbound_call', 'llamada telefónica': 'outbound_call', phone: 'outbound_call',
  presencial: 'physical',
};
const kindDe = (v) => REUNION[String(v || '').trim().toLowerCase()] || 'google_conference';
const maxDia = (v) => (/sin\s*l[ií]mite/i.test(v || '') ? 0 : parseInt(v, 10) || 0);
const PROVEEDORES = [
  { kind: 'zoom_conference', proveedor: 'Zoom' },
  { kind: 'ms_teams_conference', proveedor: 'Microsoft Teams' },
  { kind: 'google_conference', proveedor: 'Google Meet' },
];

async function guardarCv(token, by, name, value) {
  if (!by[name] || valor(by, name) === value) return;
  await ghl('PUT', `/locations/${loc}/customValues/${by[name].id}`, { token, body: { name, value } });
}

async function calendarioExistente(token, by) {
  const id = valor(by, 'onboarding_cal_id');
  if (!id) return null;
  try { return (await ghl('GET', `/calendars/${id}`, { token })).calendar || null; } catch (_) { return null; }
}

/** Crea el calendario del onboarding o, si ya existe, lo actualiza (antes se duplicaba en cada envío). */
async function asegurarCalendario(token, by) {
  const g = (n) => valor(by, n);
  if (esSi(g('onboarding_cal_omitir'))) return { status: 'omitido' };
  if (!g('onboarding_cal_nombre')) return { status: 'omitido', motivo: 'sin_nombre' };

  const { users = [] } = await ghl('GET', '/users/search', { token, version: '2023-02-21', query: { locationId: loc, companyId: COMPANY_ID } });
  const email = g('onboarding_email').toLowerCase();
  const user = users.find((u) => email && String(u.email || '').toLowerCase() === email) || users[0];
  if (!user) throw new Fallo('sin_usuarios', 'Tu cuenta no tiene usuarios para asignar al calendario. Escríbenos por soporte.');

  const duracion = parseInt(g('onboarding_cal_duracion'), 10) || 30;
  const kind = kindDe(g('onboarding_cal_reunion'));
  const lugar = kind === 'outbound_call' ? g('onboarding_telefono') : kind === 'physical' ? g('meet') : '';
  const locationConfigurations = [{ kind, location: lugar }];
  const gestion = esSi(g('onboarding_cal_gestion'));
  const body = {
    name: g('onboarding_cal_nombre'),
    description: `Agenda tu cita con ${g('onboarding_nombre_empresa')}`.trim(),
    isActive: true, calendarType: 'personal',
    teamMembers: [{ userId: user.id, priority: 0.5, isPrimary: true, locationConfigurations }],
    slotDuration: duracion, slotDurationUnit: 'mins', slotInterval: duracion, slotIntervalUnit: 'mins',
    slotBuffer: 0, slotBufferUnit: 'mins', appoinmentPerSlot: 1, appoinmentPerDay: maxDia(g('onboarding_cal_max_dia')),
    calendarCoverImage: g('logo'), autoConfirm: true, allowReschedule: gestion, allowCancellation: gestion,
    allowBookingAfter: 1, allowBookingAfterUnit: 'days', allowBookingFor: 14, allowBookingForUnit: 'days',
    eventTitle: '{{contact.name}}', eventColor: g('color primario') || '#039be5', widgetType: 'classic',
    formSubmitType: 'ThankYouMessage', formSubmitThanksMessage: 'Gracias! Tu cita ha sido agendada correctamente.',
  };

  const previo = await calendarioExistente(token, by);
  if (previo) {
    await ghl('PUT', `/calendars/${previo.id}`, { token, body });
    return { status: 'ok', accion: 'actualizado', calendarId: previo.id };
  }
  const slug = `${slugify(body.name || `${g('onboarding_nombre_empresa')}-citas`)}-${Date.now().toString().slice(-4)}`;
  const r = await ghl('POST', '/calendars/', { token, body: { ...body, locationId: loc, slug, widgetSlug: slug } });
  await guardarCv(token, by, 'onboarding_cal_id', r.calendar.id);
  return { status: 'ok', accion: 'creado', calendarId: r.calendar.id };
}

async function primerHorario(token, calId) {
  const ahora = Date.now();
  const r = await ghl('GET', `/calendars/${calId}/free-slots`, { token, version: '2023-02-21',
    query: { startDate: String(ahora), endDate: String(ahora + 7 * 86400000) } });
  const dias = Object.keys(r || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  for (const d of dias) { const s = r[d] && r[d].slots; if (s && s.length) return s[0]; }
  return null;
}

/** Prueba cada proveedor de videollamada con una cita de prueba que siempre se borra. */
async function verificarCalendario(token, by) {
  let cal = await calendarioExistente(token, by);
  if (!cal) {
    const { calendars = [] } = await ghl('GET', '/calendars/', { token, query: { locationId: loc } });
    cal = calendars[0] || null;
  }
  if (!cal) return { status: 'pendiente', mensaje: 'Aún no tienes un calendario. Completa primero el formulario de onboarding.' };
  const member = (cal.teamMembers || [])[0];
  if (!member) return { status: 'pendiente', mensaje: 'Tu calendario no tiene un usuario asignado.' };

  const email = valor(by, 'onboarding_email') || String(b.email || '').trim();
  const phone = valor(by, 'onboarding_telefono') || String(b.telefono || '').trim();
  if (!email && !phone) return { status: 'pendiente', mensaje: 'Completa tu correo o teléfono en el formulario para poder verificar.' };
  const { contact } = await ghl('POST', '/contacts/upsert', { token, body: {
    locationId: loc, firstName: valor(by, 'onboarding_nombre_empresa') || 'Prueba onboarding',
    ...(email ? { email } : {}), ...(phone ? { phone } : {}),
  } });

  const original = member.locationConfigurations || [];
  const ponerKind = (locationConfigurations) => ghl('PUT', `/calendars/${cal.id}`, { token, body: {
    teamMembers: [{ userId: member.userId, priority: member.priority || 0.5, isPrimary: true, locationConfigurations }],
  } });
  const preferido = kindDe(valor(by, 'onboarding_cal_reunion'));
  const orden = [...PROVEEDORES].sort((a, c) => Number(c.kind === preferido) - Number(a.kind === preferido));
  const duracion = (cal.slotDuration || 30) * 60000;

  for (const p of orden) {
    let citaId = null;
    try {
      await ponerKind([{ kind: p.kind, location: '' }]);
      const slot = await primerHorario(token, cal.id);
      if (!slot) { await ponerKind(original); return { status: 'pendiente', mensaje: 'Tu calendario no tiene horarios disponibles en los próximos 7 días. Revisa tu disponibilidad en el CRM.' }; }
      const cita = await ghl('POST', '/calendars/events/appointments', { token, body: {
        calendarId: cal.id, locationId: loc, contactId: contact.id, startTime: slot,
        endTime: new Date(new Date(slot).getTime() + duracion).toISOString(),
        title: 'Cita de prueba onboarding', assignedUserId: member.userId, ignoreFreeSlotValidation: true,
      } });
      citaId = cita.id;
      if (cita.address) {
        await guardarCv(token, by, 'validador_correo', 'si');
        return { status: 'ok', proveedor: p.proveedor, mensaje: `Conexión exitosa con ${p.proveedor}` };
      }
    } catch (_) { /* se prueba el siguiente proveedor */ } finally {
      if (citaId) { try { await ghl('DELETE', `/calendars/events/${citaId}`, { token, version: '2021-04-15' }); } catch (_) {} }
    }
  }
  try { await ponerKind(original); } catch (_) {}
  return { status: 'pendiente', mensaje: 'No detectamos Google Meet, Zoom ni Teams conectados. Conecta uno en tu CRM y vuelve a verificar.' };
}

/** Facebook/Instagram de ESTA subcuenta (antes estaba fija la subcuenta de pruebas). */
async function verificarRedes(token, by) {
  const r = await ghl('GET', '/ad-publishing/facebook/pages', { token, version: '2023-02-21', query: { locationId: loc, fetchExisting: 'true' } });
  const paginas = Array.isArray(r) ? r : (r && (r.pages || r.data)) || [];
  const pagina = paginas.find((x) => x && x.isConnected && x.name) || paginas.find((x) => x && x.name);
  if (!pagina) return { respuesta: { status: 'pendiente', red: 'Facebook', mensaje: 'No detectamos una página de Facebook conectada. Conéctala en tu CRM y vuelve a verificar.' } };
  await guardarCv(token, by, 'validador_redes', 'si');
  const generarRegalo = !valor(by, 'contenido_regalo');
  return {
    respuesta: { status: 'ok', red: 'Facebook', pagina: pagina.name, logo: pagina.avatar || pagina.picture || '', regalo: generarRegalo ? 'generando' : 'existente' },
    generarRegalo,
  };
}

// "Activar mi cuenta": la subcuenta aún no tiene el snapshot y el cliente avisa a la agencia.
// Cargar un snapshot en una subcuenta existente no está en la API de GHL: lo hace la agencia a mano.
const ESPERA_AVISO_MS = 2 * 3600e3; // un aviso por subcuenta cada 2 h (evita correos repetidos)
async function solicitarActivacion(token) {
  // Solo en la copia de prueba: permite simular una subcuenta sin snapshot sobre DIMETRICS.
  const simular = b.simular_sin_snapshot === true && String($workflow.name || '').includes('(v2 prueba)');
  try {
    if (simular) throw new Fallo('snapshot_pendiente', 'simulado');
    await asegurarSnapshot(token, loc);
    return { respuesta: { ok: true, status: 'ok', listo: true } };
  } catch (e) {
    if (e.estado !== 'snapshot_pendiente') throw e;
  }
  // Historial en la Data Table "Marcelo CRM - Activaciones" (el nodo siguiente registra la nueva).
  const ahora = Date.now();
  const previo = Math.max(0, ...$('Activaciones').all().filter((i) => i.json.loc === loc).map((i) => Number(i.json.solicitado) || 0));
  if (ahora - previo < ESPERA_AVISO_MS) {
    return { respuesta: { ok: true, status: 'ok', enviado: false, yaSolicitado: true, desde: new Date(previo).toISOString() } };
  }
  let info = {};
  try { info = (await ghl('GET', `/locations/${loc}`, { token })).location || {}; } catch (_) { /* el aviso sale igual */ }
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return {
    respuesta: { ok: true, status: 'ok', enviado: true, desde: new Date(ahora).toISOString() },
    aviso: {
      loc, solicitado: ahora,
      asunto: `Activar cuenta: ${info.name || loc} (falta el snapshot)`,
      html: `<p>Un cliente pidió activar su cuenta desde el portal de onboarding. Su subcuenta <b>no tiene el snapshot de Marcelo CRM</b>.</p>
<table cellpadding="4" style="border-collapse:collapse">
<tr><td><b>Cuenta</b></td><td>${esc(info.name || '—')}</td></tr>
<tr><td><b>Correo</b></td><td>${esc(info.email || '—')}</td></tr>
<tr><td><b>Teléfono</b></td><td>${esc(info.phone || '—')}</td></tr>
<tr><td><b>ID</b></td><td><code>${esc(loc)}</code></td></tr>
</table>
<p><b>Cómo activarla</b> (vista de agencia):<br>
Subcuentas → <i>${esc(info.name || loc)}</i> → menú ⋯ → <b>Cargar snapshot</b><br>
o Configuración → Snapshots → snapshot de Marcelo CRM → <b>Enviar actualización</b> → elegir esta subcuenta.</p>
<p>Abrir la subcuenta: <a href="https://app.marcelocrm.com/v2/location/${esc(loc)}/dashboard">app.marcelocrm.com/v2/location/${esc(loc)}</a></p>
<p>Cuando el snapshot quede cargado, el portal del cliente se desbloquea solo (lo vuelve a comprobar cada minuto).</p>`,
    },
  };
}

try {
  const token = await tokenSubcuenta(loc);
  if (trigger === 'solicitar_activacion') return [{ json: await solicitarActivacion(token) }];
  const { by } = await asegurarSnapshot(token, loc);
  const g = (n) => valor(by, n);
  if (trigger === 'calendario') return [{ json: { respuesta: await asegurarCalendario(token, by) } }];
  if (trigger === 'verificar_calendario') return [{ json: { respuesta: await verificarCalendario(token, by) } }];
  if (trigger === 'verificar_redes') {
    const r = await verificarRedes(token, by);
    if (!r.generarRegalo) return [{ json: { respuesta: r.respuesta } }];
    const cal = await calendarioExistente(token, by);
    return [{ json: {
      respuesta: r.respuesta, generarRegalo: true, loc, token,
      ids: { palabra_clave: by.palabra_clave.id, contenido_regalo: by.contenido_regalo.id, mensaje_bienvenida: by.mensaje_bienvenida.id },
      negocio: {
        nombre_empresa: g('onboarding_nombre_empresa'), sector: g('onboarding_sector'), producto: g('onboarding_producto'),
        publico: g('onboarding_publico'), problema: g('onboarding_problema'), resultado: g('onboarding_resultado'),
        diferenciador: g('onboarding_diferenciador'), tono: g('onboarding_tono'), instagram: g('instagram'),
        logo: g('logo'), color_primario: g('color primario') || '#039be5', color_secundario: g('color secundario') || '#00ccff',
      },
      calendarioUrl: cal && cal.widgetSlug ? `https://link.msgsndr.com/widget/booking/${cal.widgetSlug}` : '',
    } }];
  }
  throw new Fallo('datos_invalidos', `Acción desconocida: ${trigger}`);
} catch (e) {
  const c = clasificar(e);
  // El portal muestra "status" en las verificaciones; se mantiene ok/estado/mensaje para el resto.
  return [{ json: { respuesta: { ...c, status: 'error' } } }];
}
