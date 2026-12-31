// ─── Bienvenida SaaS · 1. Detectar subcuentas nuevas ───
// Cada 2 minutos se compara la lista completa de subcuentas de la agencia con las ya vistas
// (Data Table "Bienvenidas"). HighLevel no ordena por fecha, por eso se compara todo.
const PRUEBA = $workflow.name.includes('(v2 prueba)');
const b = PRUEBA ? ($('Disparador').first().json.body || {}) : {};
const MAX_POR_RONDA = 10;
const VIEJA_MS = 3 * 24 * 3600 * 1000;   // más antigua que esto = ya existía (no se le envía nada)

const todas = $('Subcuentas').all().flatMap((i) => i.json.locations || []);
if (todas.length < 50) throw new Error(`La lista de subcuentas vino incompleta (${todas.length}); no se compara para no reprocesar cuentas viejas`);
const vistas = new Set($('Bienvenidas').all().map((i) => i.json.loc).filter(Boolean));
const ahora = Date.now();

// Primera vez (tabla vacía): se registran todas como existentes, sin enviar nada.
if (!vistas.size && !(b.forzar || []).length)
  return todas.map((l) => ({ json: { accion: 'registrar', loc: l.id, estado: 'existente', plan: '', procesado: ahora } }));

const forzar = new Set(b.forzar || []);
const nuevas = todas.filter((l) => forzar.size ? forzar.has(l.id) : !vistas.has(l.id));
const salida = [];
for (const l of nuevas) {
  const edad = ahora - Date.parse(l.dateAdded || 0);
  if (!forzar.size && !(edad < VIEJA_MS)) { salida.push({ json: { accion: 'registrar', loc: l.id, estado: 'existente', plan: '', procesado: ahora } }); continue; }
  if (salida.filter((x) => x.json.accion === 'revisar').length >= MAX_POR_RONDA) continue;   // el resto, en la próxima ronda
  salida.push({ json: { accion: 'revisar', loc: l.id, nombre: l.name || '', email: l.email || '', telefono: l.phone || '',
                        edadMin: Math.round(edad / 60000), prueba: PRUEBA, emailPrueba: b.emailPrueba || '', todosLosPlanes: PRUEBA && b.todosLosPlanes === true,
                        simular: PRUEBA && b.simular ? b.simular : null,
                        destinoReal: PRUEBA && b.destinoReal === true } });
}
return salida;
