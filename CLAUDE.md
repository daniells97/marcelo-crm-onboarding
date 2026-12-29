# Marcelo CRM — Contexto para Claude Code

Proyecto independiente de Alexyah. Carpeta creada el 2026-12-29 en el VPS
srv955866 (72.60.30.78).

## Aislamiento (no mezclar con Alexyah)
- Todo el código, compose y archivos de este proyecto viven SOLO en
  /opt/dimetrics/clients/marcelo-crm. Nunca leer ni editar
  /opt/dimetrics/clients/alexyah desde este proyecto.
- Base de datos propia (nombre y usuario propios, p. ej. marcelo_crm_db /
  marcelo_crm_user). Nunca usar alexyah_db ni el usuario alexyah_user.
- Secrets en un proyecto de Infisical propio, nunca en alexyah_front.
- Contenedores con prefijo `marcelo-crm-` y compose con
  `name: marcelo-crm`. Redis propio si hace falta, no dimetrics-alexyah-redis.
- Workflows de n8n con tag `marcelo-crm`, credenciales propias, exportados
  a ./n8n-workflows/.
- Contenedores compartidos (no tocar sin pedirlo): root-traefik-1,
  dimetrics-postgres, dimetrics-pgbouncer, dimetrics-zitadel,
  dimetrics-infisical, n8n-email-response.

## Estructura
- app/            código de la aplicación
- n8n-workflows/  exportaciones JSON de los flujos de n8n
