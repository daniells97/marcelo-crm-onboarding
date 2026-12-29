# Flujos n8n del onboarding de producción (onboarding.marcelocrm.com)

El portal en Vercel (repo `daniells97/marcelo-onboarding`) llama a tres webhooks de
https://n8n.dimetrics.com.co. La lógica vive en `src/*.js` y `build.py` genera los flujos.

| Flujo n8n | ID | Webhook |
|---|---|---|
| Onboarding load | kuA9RfEZFlH4YKUY | GET `/webhook/onboarding-load?loc=` |
| onboarding-save | Oph4hkl10gb9KxZ4 | POST `/webhook/onboarding-save` |
| Marcelo CRM - Onboarding Process | 5XL3TZOWD1CnxjmP | POST `/webhook/onboarding-process` (`calendario`, `verificar_calendario`, `verificar_redes`) |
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

## Credenciales usadas
- OpenAI: "Alexiah - Open AI" (la que ya usaba producción para el regalo).
- PDFShift: "PDF shift API".
- Errores: workflow "Error Handler - Aviso de fallos" (correo).
