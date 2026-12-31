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

## Bienvenida SaaS (`welcome`, flujo `Jko9wwk6VK5866F1`, webhook `onboarding-welcome`)

Stripe → `customer.subscription.created` → n8n:

1. **Leer evento**: ignora otros eventos, suscripciones sin `contactId` (no vienen del checkout de HighLevel) o sin precios.
2. **Validar plan**: el precio debe pertenecer a un plan SaaS vivo de la agencia (`/saas/agency-plans`), no a un precio fijo.
3. **Buscar subcuenta**: `/saas/locations` con hasta 5 intentos (HighLevel tarda en crearla). Si no aparece, falla y el manejador de errores avisa por correo.
4. **Estado snapshot**: consulta si el snapshot del plan quedó cargado en la subcuenta nueva.
5. **Enviar enlace**: guarda `https://onboarding.marcelocrm.com/?loc=<subcuenta>` en `contact.onboardinglink` del contacto en Rock & Growth y llama una sola vez al webhook entrante de Rock & Growth. Si Stripe reenvía el evento, no repite nada.
6. Si el plan no trae snapshot o no quedó cargado, avisa por correo a la agencia.

Las llamadas SaaS usan la credencial `Marcelo CRM - GHL SaaS (PIT agencia)` (token en `.env` como `GHL_SAAS_PIT`, nunca en el flujo).
Modo prueba (solo en copias "(v2 prueba)"): `"prueba": true` escribe en DIMETRICS en vez de Rock & Growth y no llama al webhook entrante.
