"use client";

import { useEffect, useState } from "react";

type Data = Record<string, string>;
type Field = { key: string; label: string; type?: "text" | "textarea" | "email" | "tel" | "url" | "color" | "select" | "logo" | "check"; options?: string[]; placeholder?: string };

const STEPS: { title: string; fields: Field[] }[] = [
  { title: "Identidad", fields: [
    { key: "nombre_empresa", label: "Nombre de la empresa" },
    { key: "sector", label: "Sector" },
    { key: "producto", label: "Producto o servicio principal", type: "textarea" },
    { key: "publico", label: "¿Quién es tu cliente ideal?", type: "textarea" },
  ] },
  { title: "Propuesta de valor", fields: [
    { key: "problema", label: "¿Qué problema resuelves?", type: "textarea" },
    { key: "resultado", label: "¿Qué resultado obtiene tu cliente?", type: "textarea" },
    { key: "diferenciador", label: "¿Qué te diferencia?", type: "textarea" },
    { key: "objecion", label: "Objeción más común", type: "textarea" },
    { key: "cta", label: "Acción que quieres que tomen (CTA)" },
  ] },
  { title: "Voz y marca", fields: [
    { key: "tono", label: "Tono de comunicación", type: "select", options: ["profesional", "cercano", "inspirador", "divertido", "técnico"] },
    { key: "color_primario", label: "Color primario", type: "color" },
    { key: "color_secundario", label: "Color secundario", type: "color" },
    { key: "logo", label: "Logo", type: "logo" },
  ] },
  { title: "Contacto", fields: [
    { key: "email", label: "Correo de contacto", type: "email" },
    { key: "telefono", label: "Teléfono", type: "tel" },
    { key: "sitio_web", label: "Sitio web", type: "url", placeholder: "https://" },
  ] },
  { title: "Canales", fields: [
    { key: "instagram", label: "Instagram", placeholder: "@tuempresa" },
    { key: "facebook", label: "Facebook" },
    { key: "whatsapp", label: "WhatsApp", type: "tel" },
    { key: "meet", label: "Link de reuniones (si aplica)", type: "url" },
  ] },
  { title: "Calendario", fields: [
    { key: "cal_omitir", label: "No necesito calendario por ahora", type: "check" },
    { key: "cal_nombre", label: "Nombre del calendario", placeholder: "Consulta gratuita" },
    { key: "cal_duracion", label: "Duración de la cita", type: "select", options: ["15", "30", "45", "60", "90"] },
    { key: "cal_reunion", label: "Tipo de reunión", type: "select", options: ["Google Meet", "Zoom", "Microsoft Teams", "Llamada telefonica", "Presencial"] },
    { key: "cal_max_dia", label: "Máximo de citas por día", type: "select", options: ["Sin limite", "1", "2", "3", "5", "8", "10"] },
    { key: "cal_gestion", label: "¿Tus clientes pueden reagendar o cancelar?", type: "select", options: ["Si, sin problema", "No"] },
  ] },
];

// GHL puede tener valores guardados con otro formato (p. ej. "googlemeet", "si").
const ALIASES: Record<string, Record<string, string>> = {
  cal_reunion: { googlemeet: "Google Meet", zoom: "Zoom", teams: "Microsoft Teams", phone: "Llamada telefonica", custom: "Presencial" },
  cal_gestion: { si: "Si, sin problema", "sí": "Si, sin problema", true: "Si, sin problema", no: "No", false: "No" },
  cal_max_dia: { "0": "Sin limite" },
};
const normalize = (k: string, v: string) => ALIASES[k]?.[v.trim().toLowerCase()] ?? v;

const DEFAULTS: Data = { color_primario: "#039be5", color_secundario: "#00ccff", cal_duracion: "30", cal_reunion: "Google Meet", cal_max_dia: "Sin limite", cal_gestion: "Si, sin problema", tono: "profesional" };

export function OnboardingForm({ locationId }: { locationId: string }) {
  const [data, setData] = useState<Data>(DEFAULTS);
  const [contact, setContact] = useState("");
  const [step, setStep] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "saving" | "done" | "fatal">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/onboarding/load?loc=${encodeURIComponent(locationId)}`)
      .then(async (r) => {
        const j = await r.json();
        if (!j.ok) { setError(j.mensaje ?? "No pudimos cargar tu información."); setState("fatal"); return; }
        const loaded: Data = {};
        for (const s of STEPS) for (const f of s.fields) if (j[f.key]) loaded[f.key] = normalize(f.key, String(j[f.key]));
        setData((d) => ({ ...d, ...loaded }));
        setContact(j.nombre_contacto?.trim() ?? "");
        setState(j.completed ? "done" : "ready");
      })
      .catch(() => { setError("No pudimos conectar. Intenta de nuevo."); setState("fatal"); });
  }, [locationId]);

  const set = (k: string, v: string) => setData((d) => ({ ...d, [k]: v }));
  const last = step === STEPS.length - 1;

  async function save(completo: boolean) {
    setState("saving"); setError("");
    const keys = completo ? STEPS.flatMap((s) => s.fields.map((f) => f.key)) : STEPS[step]!.fields.map((f) => f.key);
    const body: Record<string, unknown> = { locationId, formulario_completo: completo };
    for (const k of keys) if (data[k] !== undefined) body[k] = data[k];
    try {
      const r = await fetch("/api/onboarding/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.mensaje ?? "No pudimos guardar.");
      if (completo) setState("done"); else { setStep((s) => s + 1); setState("ready"); }
    } catch (e) { setError((e as Error).message); setState("ready"); }
  }

  function onLogo(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError("El logo debe pesar menos de 5 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => set("logo", String(reader.result));
    reader.readAsDataURL(file);
  }

  if (state === "loading") return <div className="card"><p className="muted">Cargando…</p></div>;
  if (state === "fatal") return <div className="card"><h1>No pudimos abrir tu onboarding</h1><p className="error">{error}</p></div>;
  if (state === "done") return (
    <div className="card"><h1>¡Listo{contact ? `, ${contact}` : ""}!</h1>
      <p className="muted">Recibimos tu información. Estamos configurando tu cuenta.</p>
      <Connections locationId={locationId} />
      <div className="actions"><button className="secondary" onClick={() => { setStep(0); setState("ready"); }}>Revisar mis respuestas</button></div>
    </div>
  );

  const s = STEPS[step]!;
  const omitCal = data.cal_omitir === "true";
  return (
    <div className="card">
      <p className="muted">{contact ? `Hola ${contact} · ` : ""}Paso {step + 1} de {STEPS.length}</p>
      <h1>{s.title}</h1>
      <div className="progress"><div style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
      <form onSubmit={(e) => { e.preventDefault(); void save(last); }}>
        {s.fields.map((f) => {
          if (omitCal && f.key.startsWith("cal_") && f.key !== "cal_omitir") return null;
          const v = data[f.key] ?? "";
          const id = `f-${f.key}`;
          if (f.type === "check") return (
            <label key={f.key} className="check"><input id={id} type="checkbox" checked={v === "true"} onChange={(e) => set(f.key, String(e.target.checked))} />{f.label}</label>
          );
          return (
            <div key={f.key}>
              <label htmlFor={id}>{f.label}</label>
              {f.type === "textarea" ? <textarea id={id} value={v} onChange={(e) => set(f.key, e.target.value)} />
                : f.type === "select" ? <select id={id} value={v} onChange={(e) => set(f.key, e.target.value)}>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
                : f.type === "logo" ? <>
                    <input id={id} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => onLogo(e.target.files?.[0])} />
                    {v && <img className="logo-preview" src={v} alt="Logo" />}
                  </>
                : <input id={id} type={f.type ?? "text"} value={v} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />}
            </div>
          );
        })}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="secondary" disabled={step === 0 || state === "saving"} onClick={() => setStep((x) => x - 1)}>Atrás</button>
          <button type="submit" disabled={state === "saving"}>{state === "saving" ? "Guardando…" : last ? "Finalizar" : "Siguiente"}</button>
        </div>
      </form>
    </div>
  );
}

type Check = { status?: string; mensaje?: string; proveedor?: string | null; pagina?: string; regalo?: string };

/** Verificaciones que antes disparaba el formulario contra el webhook onboarding-process. */
function Connections({ locationId }: { locationId: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [res, setRes] = useState<Record<string, Check>>({});
  const run = async (trigger: "verificar_calendario" | "verificar_redes") => {
    setBusy(trigger);
    try {
      const r = await fetch("/api/onboarding/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationId, trigger }) });
      const j = (await r.json()) as Check;
      setRes((x) => ({ ...x, [trigger]: j }));
    } catch { setRes((x) => ({ ...x, [trigger]: { mensaje: "No pudimos verificar. Intenta de nuevo." } })); }
    setBusy(null);
  };
  const cal = res.verificar_calendario, fb = res.verificar_redes;
  return (
    <div style={{ marginTop: 20 }}>
      <label>Videollamadas</label>
      <button type="button" disabled={busy !== null} onClick={() => run("verificar_calendario")}>{busy === "verificar_calendario" ? "Verificando…" : "Verificar Zoom / Teams / Meet"}</button>
      {cal && <p className={cal.status === "ok" ? "muted" : "error"}>{cal.mensaje}</p>}
      <label>Facebook</label>
      <button type="button" disabled={busy !== null} onClick={() => run("verificar_redes")}>{busy === "verificar_redes" ? "Verificando…" : "Verificar página de Facebook"}</button>
      {fb && <p className={fb.status === "ok" ? "muted" : "error"}>{fb.status === "ok" ? `Conectada: ${fb.pagina}. ${fb.regalo === "generando" ? "Estamos preparando tu regalo." : ""}` : fb.mensaje}</p>}
    </div>
  );
}
