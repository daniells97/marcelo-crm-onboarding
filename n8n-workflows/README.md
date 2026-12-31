# Flujos n8n del onboarding de producción (onboarding.marcelocrm.com)

El portal en Vercel (repo `daniells97/marcelo-onboarding`) llama a tres webhooks de
https://n8n.dimetrics.com.co. La lógica vive en `src/*.js` y `build.py` genera los flujos.

| Flujo n8n | ID | Webhook |
|---|---|---|
| Onboarding load | kuA9RfEZFlH4YKUY | GET `/webhook/onboarding-load?loc=` |
| onboarding-save | Oph4hkl10gb9KxZ4 | POST `/webhook/onboarding-save` |
| Marcelo CRM - Onboarding Process | 5XL3TZOWD1CnxjmP | POST `/webhook/onboarding-process` (`calendario`, `verificar_calendario`, `verificar_redes`, `solicitar_activacion`) |
| GHL - Refrescar token | kGOPAAHyhRozgHXH | cada hora; dueño del token de agencia (Data Table "Accesos") |

## Cambiar algo
1. Editar `src/*.js` (no editar los nodos Code en n8n: se sobrescriben).
2. `python3 src/build.py --prueba` → crea copias con webhooks `*-v2`; probarlas sobre DIMETRICS.
3. `python3 src/build.py` → `build/*.json`; `PUT /api/v1/workflows/<id>` y luego
   `POST /api/v1/workflows/<id>/activate` (en n8n 2.x hay que reactivar para publicar).

## Filtro del snapshot
Antes de cargar o guardar se revisan los valores personalizados de la subcuenta (`SNAPSHOT`
en `src/common.js`):
- sin los marcadores del snapshot → `{ ok:false, estado:"snapshot_pendiente" }` y el portal
  muestra "Tu cuenta se está preparando" (recomprueba solo cada 60 s);
- snapshot de una versión anterior → se crean automáticamente los valores que falten.

## "Activar mi cuenta" (subcuenta sin snapshot)
GHL no permite cargar un snapshot en una subcuenta existente por API: lo hace la agencia
(Subcuentas → ⋯ → Cargar snapshot). El portal ofrece el botón "Activar mi cuenta", que llama a
`solicitar_activacion`: si falta el snapshot, envía un correo a `AVISO_ACTIVACION_EMAIL` (.env)
con los datos de la subcuenta, como máximo uno cada 2 h por subcuenta (historial en la Data
Table "Marcelo CRM - Activaciones", IpxP5kymQsEjeRNE). En la copia de prueba se puede simular
una cuenta sin snapshot con `"simular_sin_snapshot": true` (se ignora en producción).

`build/` se genera con `build.py` y no se versiona (lleva el correo del .env).

## Credenciales usadas
- OpenAI: "Alexiah - Open AI" (la que ya usaba producción para el regalo).
- PDFShift: "PDF shift API".
- Errores: workflow "Error Handler - Aviso de fallos" (correo).
- Avisos de activación: Outlook "Daniel - Microsoft Outlook API".

## Bienvenida SaaS (`welcome`, flujo `Jko9wwk6VK5866F1`, cada 2 minutos)

No depende de Stripe: n8n revisa cada 2 minutos la lista completa de subcuentas de la agencia (HighLevel no la ordena por fecha) y la compara con la Data Table **"Marcelo CRM - Bienvenidas"** (`jEJ7kFCgow5aMmJb`: loc, estado, plan, procesado).

- **Primera ronda** con la tabla vacía: registra todas como `existente` sin enviar nada. Cuentas de más de 3 días que aparezcan después también se registran como `existente`.
- **Cuenta nueva**: plan SaaS → suscripción `active`/`trialing` → portal listo (`onboarding-load`) → comprador en Rock & Growth (por correo; si no, teléfono) → escribe `contact.onboardinglink` y llama una vez al webhook entrante de Rock & Growth.
- **Reintentos**: si el plan, la suscripción o el snapshot aún no están listos, se reintenta en cada ronda hasta 15 min; los errores, hasta 30 min, y luego se avisa por correo.
- **Avisos a la agencia** (Outlook): comprador no encontrado (con el enlace para enviarlo a mano), cuenta sin snapshot, error persistente.
- **Modo prueba** (`welcome-process.js`): `MODO_PRUEBA = true` solo escribe y mete en el flujo de bienvenida de Rock & Growth ("Webhook to Email Notification", b46d6f7a…, vía `POST /contacts/{id}/workflow/{id}`) a los contactos cuyo correo esté en `BIENVENIDA_CORREOS_PRUEBA` (.env; por defecto `AVISO_ACTIVACION_EMAIL`). Cualquier otra cuenta queda como `omitido_modo_prueba` y solo se avisa a la agencia. `SOLO_PLANES` limita además a "Marcelo CRM 2026".
- Máximo 10 cuentas nuevas por ronda; si la lista de subcuentas viene incompleta (< 50), no se compara.

Estados registrados: `existente`, `omitido_modo_prueba`, `enviado`, `enviado_sin_snapshot`, `sin_contacto`, `plan_no_habilitado`, `sin_plan_saas`, `suscripcion_<estado>`, `error`.
Copia de prueba ("(v2 prueba)"): se dispara por webhook `onboarding-welcome-v2` con `{forzar:[loc], emailPrueba, todosLosPlanes, simular:{planId, estado}}` (simula la compra sin pagar) y escribe en DIMETRICS, sin llamar a Rock & Growth; con `destinoReal:true` usa Rock & Growth y el flujo real (solo correos de prueba). El flujo de GHL además solo envía a contactos con la etiqueta "prueba bienvenida marcelo crm": quitar ese filtro al salir del modo prueba.

## Avance del onboarding → Rock & Growth (`progress.js`)
Flujo "Marcelo CRM - Avance del onboarding (Rock & Growth)" (Rs6dEMPiba3IkE9m), cada 10 minutos.
- La bienvenida, al enviar el enlace, registra `loc, contacto, email, creado` en la Data Table
  "Marcelo CRM - Seguimiento onboarding" (m6n015qTZ60PG44r).
- Durante 10 días lee el portal (`onboarding-load`) y copia al contacto de Rock & Growth:
  - `contact.onboarding__avance_` ("Onboarding · avance (%)"): 5 pasos (formulario, gmail, whatsapp, redes, dominio), 20 % cada uno.
  - Etiqueta "onboarding completado" al llegar a 100 %.
  Solo escribe si el valor cambió.
- `MODO_PRUEBA = true`: solo escribe en contactos cuyo correo esté en `BIENVENIDA_CORREOS_PRUEBA`.
- Copia de prueba: webhook `onboarding-progress-v2`, `{simularPasos:[...]}` simula el avance.
