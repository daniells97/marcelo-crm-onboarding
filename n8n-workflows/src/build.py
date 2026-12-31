#!/usr/bin/env python3
"""Genera los 4 flujos del onboarding de producción (Marcelo CRM) desde src/*.js.

    python3 build.py --prueba   → copias de prueba con webhooks *-v2
    python3 build.py            → flujos de producción (mismos webhooks de siempre)

Escribe ../build/<clave>.json con {name, nodes, connections, settings} listo para
PUT /api/v1/workflows/<id> (producción) o POST /api/v1/workflows (prueba).
"""
import json, os, sys, uuid
from pathlib import Path

SRC = Path(__file__).parent
OUT = SRC.parent / "build"
PRUEBA = "--prueba" in sys.argv
SUF = "-v2" if PRUEBA else ""
N8N = "https://n8n.dimetrics.com.co/webhook"

ACCESOS_TABLE = "EixKJS9juzT56Xx5"
ACTIVACIONES_TABLE = "IpxP5kymQsEjeRNE"  # "Marcelo CRM - Activaciones": loc + solicitado (ms)
ERROR_WF = "202aefc9-d3cd-4069-9535-b6b098090b8c"  # "Error Handler - Aviso de fallos" (correo)
OUTLOOK_CRED = {"microsoftOutlookOAuth2Api": {"id": "XOIFXL6wwf38DcrJ", "name": "Daniel - Microsoft Outlook API"}}
# Destinatario de "Activar mi cuenta": se lee del .env para no dejar el correo en el repositorio.
def _env(k):
    for l in (SRC.parent.parent / ".env").read_text().splitlines():
        if l.startswith(k + "="): return l.split("=", 1)[1].strip().strip('"')
    return os.environ.get(k, "")
AVISO_EMAIL = _env("AVISO_ACTIVACION_EMAIL")
if not AVISO_EMAIL: sys.exit("Falta AVISO_ACTIVACION_EMAIL en ../../.env")
OPENAI_CRED = {"openAiApi": {"id": "a2BzKWrXNvk44kAu", "name": "Alexiah - Open AI"}}
PDFSHIFT_CRED = {"httpBasicAuth": {"id": "YBwa0PgBEj1QMPdg", "name": "PDF shift API"}}
# webhookId de producción: se conservan para no cambiar las URLs registradas.
WEBHOOK_IDS = {"load": "15b96f76-7238-48f7-9750-650e9a4b3cf8", "save": "9851b9e5-0de2-426c-9acd-bfb1f032d36b", "process": "marcelo-onboarding",
               "welcome": None}
# Token de integración privada de la agencia (planes y subcuentas SaaS, estado de snapshots).
SAAS_CRED = {"httpHeaderAuth": {"id": "dEryNMniLBEQmfR0", "name": "Marcelo CRM - GHL SaaS (PIT agencia)"}}

COMMON = (SRC / "common.js").read_text()
code = lambda *files: "\n".join((SRC / f).read_text() for f in files)


def node(name, type_, params, x, y=0, version=1, **extra):
    n = {"id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"marcelo-crm/{name}{SUF}")), "name": name,
         "type": type_, "typeVersion": version, "position": [x, y], "parameters": params}
    n.update(extra)
    return n


def webhook(path, method, x, key):
    params = {"path": path + SUF, "responseMode": "responseNode", "options": {}}
    if method != "GET":
        params["httpMethod"] = method
    wid = WEBHOOK_IDS[key] if not PRUEBA and WEBHOOK_IDS[key] else str(uuid.uuid5(uuid.NAMESPACE_URL, f"wh/{path}{SUF}"))
    return node("Webhook", "n8n-nodes-base.webhook", params, x, version=2, webhookId=wid)


def accesos(x):
    return node("Accesos", "n8n-nodes-base.dataTable", {
        "operation": "get",
        "dataTableId": {"__rl": True, "value": ACCESOS_TABLE, "mode": "id"},
    }, x, version=1.1)


def activaciones_get(x):
    # alwaysOutputData: con la tabla vacía el flujo sigue igual.
    return node("Activaciones", "n8n-nodes-base.dataTable", {
        "operation": "get", "returnAll": True,
        "dataTableId": {"__rl": True, "value": ACTIVACIONES_TABLE, "mode": "id"},
    }, x, version=1.1, alwaysOutputData=True)


def activaciones_insert(x, y):
    col = lambda n, t: {"id": n, "displayName": n, "required": False, "defaultMatch": False, "display": True,
                        "type": t, "readOnly": False, "removed": False}
    return node("Registrar activación", "n8n-nodes-base.dataTable", {
        "operation": "insert",
        "dataTableId": {"__rl": True, "value": ACTIVACIONES_TABLE, "mode": "id"},
        "columns": {"mappingMode": "defineBelow", "matchingColumns": [],
                    "value": {"loc": "={{ $('Procesar').first().json.aviso.loc }}",
                              "solicitado": "={{ $('Procesar').first().json.aviso.solicitado }}"},
                    "schema": [col("loc", "string"), col("solicitado", "number")],
                    "attemptToConvertTypes": False, "convertFieldsToString": False},
        "options": {}}, x, y, version=1.1)


def code_node(name, js, x, y=0):
    return node(name, "n8n-nodes-base.code", {"jsCode": js}, x, y, version=2)


def respond(x, body_expr=None, y=0):
    p = {"options": {"responseHeaders": {"entries": [
        {"name": "Access-Control-Allow-Origin", "value": "*"},
        {"name": "Cache-Control", "value": "no-store"},
    ]}}}
    if body_expr:
        p.update(respondWith="json", responseBody=body_expr)
    return node("Responder", "n8n-nodes-base.respondToWebhook", p, x, y, version=1.1)


def if_true(name, expr, x, y=0):
    return node(name, "n8n-nodes-base.if", {
        "conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                       "conditions": [{"id": str(uuid.uuid5(uuid.NAMESPACE_URL, name)), "leftValue": expr, "rightValue": "",
                                       "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                       "combinator": "and"},
        "options": {}}, x, y, version=2.2)


def upload_media(name, token_expr, field, x, y=0):
    return node(name, "n8n-nodes-base.httpRequest", {
        "method": "POST", "url": "https://services.leadconnectorhq.com/medias/upload-file",
        "sendHeaders": True, "headerParameters": {"parameters": [
            {"name": "Authorization", "value": "=Bearer " + token_expr}, {"name": "Version", "value": "2021-07-28"}]},
        "sendBody": True, "contentType": "multipart-form-data", "bodyParameters": {"parameters": [
            {"name": "hosted", "value": "false"},
            {"parameterType": "formBinaryData", "name": "file", "inputDataFieldName": field}]},
        "options": {"timeout": 60000}}, x, y, version=4.2, onError="continueRegularOutput", retryOnFail=True, maxTries=2)


def link(*pairs):
    c = {}
    for src, dst, *out in pairs:
        i = out[0] if out else 0
        c.setdefault(src, {"main": []})
        while len(c[src]["main"]) <= i:
            c[src]["main"].append([])
        c[src]["main"][i].append({"node": dst, "type": "main", "index": 0})
    return c


SETTINGS = {"executionOrder": "v1", "errorWorkflow": ERROR_WF, "callerPolicy": "workflowsFromSameOwner",
            "saveDataErrorExecution": "all", "saveDataSuccessExecution": "all", "saveManualExecutions": True}
nombre = lambda n: f"{n} (v2 prueba)" if PRUEBA else n

load = {
    "name": nombre("Onboarding load"),
    "nodes": [webhook("onboarding-load", "GET", 0, "load"), accesos(220),
              code_node("Cargar onboarding", code("common.js", "load.js"), 440), respond(660)],
    "connections": link(("Webhook", "Accesos"), ("Accesos", "Cargar onboarding"), ("Cargar onboarding", "Responder")),
}

save = {
    "name": nombre("onboarding-save"),
    "nodes": [
        webhook("onboarding-save", "POST", 0, "save"), accesos(220),
        code_node("Preparar guardado", code("common.js", "save-prepare.js"), 440),
        if_true("¿Logo nuevo?", "={{ $json.logoNuevo }}", 660),
        upload_media("Subir logo", "{{ $json.token }}", "logo", 880, -160),
        code_node("Guardar en GHL", code("common.js", "save-commit.js"), 1100),
        respond(1320),
        if_true("¿Crear calendario?", "={{ $json.crear_calendario }}", 1540),
        node("Crear calendario", "n8n-nodes-base.httpRequest", {
            "method": "POST", "url": f"{N8N}/onboarding-process{SUF}", "sendBody": True, "specifyBody": "json",
            "jsonBody": "={{ JSON.stringify({ trigger: 'calendario', locationId: $json.loc }) }}",
            "options": {"timeout": 120000}}, 1760, version=4.2, retryOnFail=True, maxTries=2),
    ],
    "connections": link(("Webhook", "Accesos"), ("Accesos", "Preparar guardado"), ("Preparar guardado", "¿Logo nuevo?"),
                        ("¿Logo nuevo?", "Subir logo", 0), ("¿Logo nuevo?", "Guardar en GHL", 1),
                        ("Subir logo", "Guardar en GHL"), ("Guardar en GHL", "Responder"),
                        ("Responder", "¿Crear calendario?"), ("¿Crear calendario?", "Crear calendario", 0)),
}

process = {
    "name": nombre("Marcelo CRM - Onboarding Process"),
    "nodes": [
        webhook("onboarding-process", "POST", 0, "process"), accesos(220), activaciones_get(330),
        code_node("Procesar", code("common.js", "process.js"), 440),
        respond(660, "={{ JSON.stringify($json.respuesta) }}"),
        if_true("¿Generar regalo?", "={{ $('Procesar').first().json.generarRegalo === true }}", 880),
        code_node("Preparar IA", code("gift-prompt.js"), 1100),
        node("IA: contenido del regalo", "n8n-nodes-base.httpRequest", {
            "method": "POST", "url": "https://api.openai.com/v1/chat/completions",
            "authentication": "predefinedCredentialType", "nodeCredentialType": "openAiApi",
            "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}",
            "options": {"timeout": 120000}}, 1320, version=4.2, credentials=OPENAI_CRED, retryOnFail=True, maxTries=2),
        code_node("Armar guía", code("gift-template.js", "gift-render.js"), 1540),
        node("PDFShift", "n8n-nodes-base.httpRequest", {
            "method": "POST", "url": "https://api.pdfshift.io/v3/convert/pdf",
            "authentication": "genericCredentialType", "genericAuthType": "httpBasicAuth",
            "sendBody": True, "specifyBody": "json",
            "jsonBody": "={{ JSON.stringify({ source: $json.html, format: '800x1000px', margin: '0', landscape: false, use_print: false }) }}",
            "options": {"timeout": 120000, "response": {"response": {"responseFormat": "file", "outputPropertyName": "data"}}}},
            1760, version=4.2, credentials=PDFSHIFT_CRED, retryOnFail=True, maxTries=2),
        upload_media("Subir PDF", "{{ $('Procesar').first().json.token }}", "data", 1980),
        code_node("Guardar regalo", code("common.js", "gift-save.js"), 2200),
        if_true("¿Avisar activación?", "={{ !!$('Procesar').first().json.aviso }}", 880, 220),
        node("Avisar a la agencia", "n8n-nodes-base.microsoftOutlook", {
            "resource": "message", "operation": "send", "toRecipients": AVISO_EMAIL,
            "subject": "={{ $('Procesar').first().json.aviso.asunto }}",
            "bodyContent": "={{ $('Procesar').first().json.aviso.html }}",
            "additionalFields": {"bodyContentType": "html"}},
            1320, 220, version=2, credentials=OUTLOOK_CRED, retryOnFail=True, maxTries=3),
        activaciones_insert(1100, 220),
    ],
    "connections": link(("Webhook", "Accesos"), ("Accesos", "Activaciones"), ("Activaciones", "Procesar"), ("Procesar", "Responder"),
                        ("Responder", "¿Generar regalo?"), ("¿Generar regalo?", "Preparar IA", 0),
                        ("Responder", "¿Avisar activación?"), ("¿Avisar activación?", "Registrar activación", 0), ("Registrar activación", "Avisar a la agencia"),
                        ("Preparar IA", "IA: contenido del regalo"), ("IA: contenido del regalo", "Armar guía"),
                        ("Armar guía", "PDFShift"), ("PDFShift", "Subir PDF"), ("Subir PDF", "Guardar regalo")),
}


def saas_get(name, url, version, x, y=0, **extra):
    return node(name, "n8n-nodes-base.httpRequest", {
        "url": url, "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Version", "value": version}, {"name": "Accept", "value": "application/json"}]},
        "options": {"timeout": 30000}}, x, y, version=4.2, credentials=SAAS_CRED, **extra)


# Correos de prueba de la bienvenida (modo prueba): .env BIENVENIDA_CORREOS_PRUEBA="a@x.com,b@y.com"; por defecto el aviso.
CORREOS_PRUEBA = [c.strip().lower() for c in (_env("BIENVENIDA_CORREOS_PRUEBA") or AVISO_EMAIL).split(",") if c.strip()] + \
    (["prueba.bienvenida.saas@example.com"] if PRUEBA else [])
C = "5OQpt7Ptle5fupDC3pRY"
BIENVENIDAS_TABLE = "fmTB8ImRjiV2TBsm" if PRUEBA else "jEJ7kFCgow5aMmJb"   # loc, estado, plan, procesado (ms)
if PRUEBA:   # la copia de prueba se dispara a mano por webhook ({forzar:[loc], emailPrueba})
    disparador = node("Disparador", "n8n-nodes-base.webhook", {"httpMethod": "POST", "path": "onboarding-welcome-v2", "options": {}}, 0, version=2,
                      webhookId=str(uuid.uuid5(uuid.NAMESPACE_URL, "wh/onboarding-welcome-v2")))
else:
    disparador = node("Disparador", "n8n-nodes-base.scheduleTrigger", {"rule": {"interval": [{"field": "minutes", "minutesInterval": 2}]}}, 0, version=1.2)
SEGUIMIENTO_TABLE = "rfNKIyBWnmqAdN1p" if PRUEBA else "m6n015qTZ60PG44r"   # loc, contacto, email, creado (ms)
bcol = lambda n, t: {"id": n, "displayName": n, "required": False, "defaultMatch": False, "display": True, "type": t, "readOnly": False, "removed": False}
welcome = {
    "name": nombre("Marcelo CRM - Bienvenida SaaS (enlace de onboarding)"),
    "nodes": [
        disparador,
        node("Subcuentas", "n8n-nodes-base.httpRequest", {
            "url": "https://services.leadconnectorhq.com/locations/search", "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
            "sendQuery": True, "queryParameters": {"parameters": [{"name": "companyId", "value": C}, {"name": "limit", "value": "100"}]},
            "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Version", "value": "2021-07-28"}]},
            "options": {"timeout": 30000, "pagination": {"pagination": {
                "parameters": {"parameters": [{"type": "qs", "name": "skip", "value": "={{ $pageCount * 100 }}"}]},
                "paginationCompleteWhen": "other", "completeExpression": "={{ ($response.body.locations || []).length < 100 }}",
                "limitPagesFetched": True, "maxRequests": 20}}}}, 220, version=4.2, credentials=SAAS_CRED, retryOnFail=True, maxTries=3),
        node("Bienvenidas", "n8n-nodes-base.dataTable", {"operation": "get", "returnAll": True,
             "dataTableId": {"__rl": True, "value": BIENVENIDAS_TABLE, "mode": "id"}}, 440, version=1.1, alwaysOutputData=True, executeOnce=True),
        code_node("Detectar nuevas", code("welcome-detect.js"), 660),
        node("¿Revisar?", "n8n-nodes-base.if", {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
             "conditions": [{"id": "revisar", "leftValue": "={{ $json.accion }}", "rightValue": "revisar", "operator": {"type": "string", "operation": "equals"}}],
             "combinator": "and"}, "options": {}}, 880, version=2.2),
        saas_get("Suscripción SaaS", f"=https://services.leadconnectorhq.com/saas/get-saas-subscription/{{{{ $json.loc }}}}?companyId={C}", "2021-04-15", 1100,
                 onError="continueRegularOutput", retryOnFail=True, maxTries=2),
        saas_get("Planes SaaS", f"https://services.leadconnectorhq.com/saas/agency-plans/{C}", "2021-04-15", 1320, -100, executeOnce=True, retryOnFail=True, maxTries=3),
        node("Accesos", "n8n-nodes-base.dataTable", {"operation": "get", "dataTableId": {"__rl": True, "value": ACCESOS_TABLE, "mode": "id"}}, 1540, version=1.1, executeOnce=True),
        code_node("Procesar", code("common.js", "welcome-process.js").replace("__CORREOS_PRUEBA__", json.dumps(CORREOS_PRUEBA)), 1760),
        node("¿Registrar?", "n8n-nodes-base.if", {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
             "conditions": [{"id": "registrar", "leftValue": "={{ $json.registrar === true || $json.accion === 'registrar' }}", "rightValue": "",
                             "operator": {"type": "boolean", "operation": "true", "singleValue": True}}], "combinator": "and"}, "options": {}}, 1980, version=2.2),
        node("Registrar", "n8n-nodes-base.dataTable", {"operation": "insert", "dataTableId": {"__rl": True, "value": BIENVENIDAS_TABLE, "mode": "id"},
             "columns": {"mappingMode": "defineBelow", "matchingColumns": [],
                         "value": {"loc": "={{ $json.loc }}", "estado": "={{ $json.estado }}", "plan": "={{ $json.plan }}", "procesado": "={{ $json.procesado }}"},
                         "schema": [bcol("loc", "string"), bcol("estado", "string"), bcol("plan", "string"), bcol("procesado", "number")],
                         "attemptToConvertTypes": False, "convertFieldsToString": False}, "options": {}}, 2200, version=1.1),
        if_true("¿Avisar?", "={{ !!$json.aviso }}", 2200, 200),
        if_true("¿Seguir avance?", "={{ $json.seguir === true }}", 2200, -200),
        node("Seguir avance", "n8n-nodes-base.dataTable", {"operation": "insert", "dataTableId": {"__rl": True, "value": SEGUIMIENTO_TABLE, "mode": "id"},
             "columns": {"mappingMode": "defineBelow", "matchingColumns": [],
                         "value": {"loc": "={{ $json.loc }}", "contacto": "={{ $json.contactId }}", "email": "={{ $json.contactoEmail }}", "creado": "={{ $json.procesado }}"},
                         "schema": [bcol("loc", "string"), bcol("contacto", "string"), bcol("email", "string"), bcol("creado", "number")],
                         "attemptToConvertTypes": False, "convertFieldsToString": False}, "options": {}}, 2420, -200, version=1.1),
        node("Avisar a la agencia", "n8n-nodes-base.microsoftOutlook", {
            "resource": "message", "operation": "send", "toRecipients": AVISO_EMAIL,
            "subject": "={{ $json.aviso.asunto }}", "bodyContent": "={{ $json.aviso.html }}",
            "additionalFields": {"bodyContentType": "html"}}, 2420, 200, version=2, credentials=OUTLOOK_CRED, retryOnFail=True, maxTries=3),
    ],
    "connections": link(("Disparador", "Subcuentas"), ("Subcuentas", "Bienvenidas"), ("Bienvenidas", "Detectar nuevas"), ("Detectar nuevas", "¿Revisar?"),
                        ("¿Revisar?", "Suscripción SaaS", 0), ("¿Revisar?", "¿Registrar?", 1),
                        ("Suscripción SaaS", "Planes SaaS"), ("Planes SaaS", "Accesos"), ("Accesos", "Procesar"), ("Procesar", "¿Registrar?"),
                        ("¿Registrar?", "Registrar", 0), ("¿Registrar?", "¿Avisar?", 0), ("¿Avisar?", "Avisar a la agencia", 0),
                        ("¿Registrar?", "¿Seguir avance?", 0), ("¿Seguir avance?", "Seguir avance", 0)),
}

if PRUEBA:
    disparador_av = node("Disparador", "n8n-nodes-base.webhook", {"httpMethod": "POST", "path": "onboarding-progress-v2", "responseMode": "lastNode", "options": {}}, 0, version=2,
                         webhookId=str(uuid.uuid5(uuid.NAMESPACE_URL, "wh/onboarding-progress-v2")))
else:
    disparador_av = node("Disparador", "n8n-nodes-base.scheduleTrigger", {"rule": {"interval": [{"field": "minutes", "minutesInterval": 10}]}}, 0, version=1.2)
progress = {
    "name": nombre("Marcelo CRM - Avance del onboarding (Rock & Growth)"),
    "nodes": [
        disparador_av,
        node("Seguimiento", "n8n-nodes-base.dataTable", {"operation": "get", "returnAll": True,
             "dataTableId": {"__rl": True, "value": SEGUIMIENTO_TABLE, "mode": "id"}}, 220, version=1.1, alwaysOutputData=True, executeOnce=True),
        node("Accesos", "n8n-nodes-base.dataTable", {"operation": "get", "dataTableId": {"__rl": True, "value": ACCESOS_TABLE, "mode": "id"}}, 440, version=1.1, executeOnce=True),
        code_node("Copiar avance", code("common.js", "progress.js").replace("__CORREOS_PRUEBA__", json.dumps(CORREOS_PRUEBA)), 660),
    ],
    "connections": link(("Disparador", "Seguimiento"), ("Seguimiento", "Accesos"), ("Accesos", "Copiar avance")),
}

OUT.mkdir(exist_ok=True)
for key, wf in {"load": load, "save": save, "process": process, "welcome": welcome, "progress": progress}.items():
    wf["settings"] = SETTINGS
    (OUT / f"{key}{SUF}.json").write_text(json.dumps(wf, ensure_ascii=False, indent=1))
    print(OUT / f"{key}{SUF}.json", len(wf["nodes"]), "nodos")
