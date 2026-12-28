# app/config.py — Configuracion del servicio indicadores-api.
# Todo sale de variables de entorno (Coolify). Nunca hardcodear tokens aca.

import os
from datetime import date

from dotenv import load_dotenv

load_dotenv()

# ---------- NetSuite (OAuth 2.0 Client Credentials / M2M + SuiteQL) ----------
# Misma integracion que informe-mkt-api ("SP Servicios internos M2M", rol
# SP WEB SERVICE INTEGRATION). Se puede reutilizar su certificado o subir uno propio.
NETSUITE_ACCOUNT_ID = os.getenv("NETSUITE_ACCOUNT_ID", "")
NETSUITE_CLIENT_ID = os.getenv("NETSUITE_CLIENT_ID")
NETSUITE_CERT_ID = os.getenv("NETSUITE_CERT_ID")
NETSUITE_PRIVATE_KEY = os.getenv("NETSUITE_PRIVATE_KEY", "").replace("\\n", "\n")
NETSUITE_PRIVATE_KEY_PATH = os.getenv("NETSUITE_PRIVATE_KEY_PATH")
# Consultas SuiteQL simultaneas (lotes de ids y paginas). La cuenta comparte su
# limite de concurrencia con otras integraciones: 3 deja margen.
NETSUITE_CONCURRENCIA = int(os.getenv("NETSUITE_CONCURRENCIA", "3"))

# ---------- GHL ----------
GHL_API_TOKEN = os.getenv("GHL_API_TOKEN")
# Token de la integracion con permiso sobre objetos personalizados (encuestas).
# Si queda vacio se usa GHL_API_TOKEN.
GHL_OBJETOS_API_TOKEN = os.getenv("GHL_OBJETOS_API_TOKEN") or GHL_API_TOKEN
GHL_LOCATION_ID = os.getenv("GHL_LOCATION_ID")
# Clave del objeto personalizado de encuestas (ej. "custom_objects.encuestas").
# Si queda vacio, el servicio busca el objeto cuyo nombre contenga "encuesta".
GHL_OBJETO_ENCUESTAS = os.getenv("GHL_OBJETO_ENCUESTAS", "").strip()

# ---------- Supabase (web interna) ----------
# Anon key + access token del usuario (o del usuario tecnico): decide RLS.
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY")

# ---------- Casos de instalacion (tabla comun ind_caso_instalacion) ----------
# Busqueda 2560: casos "creado despues del 1/1/2026 23:59" (desde inclusive),
# asignados a 133 (parametro case_assigned de los RESTlets de Power BI). La
# usan Posventa e Instalaciones. Se aceptan los nombres viejos POSVENTA_* para
# no tener que tocar las variables ya cargadas en Coolify.
CASOS_INSTALACION_DESDE = date.fromisoformat(
    os.getenv("CASOS_INSTALACION_DESDE") or os.getenv("POSVENTA_CASOS_DESDE") or "2026-01-02")
CASOS_INSTALACION_ASIGNADO_A = int(
    os.getenv("CASOS_INSTALACION_ASIGNADO_A") or os.getenv("POSVENTA_ASIGNADO_A") or "133")

# ---------- Casos de ampliaciones (misma tabla comun, otro alcance) ----------
# Misma busqueda 2560 y misma fecha de corte, asignados a 232 (Jefe de
# Instalaciones - Alarmas Ampliaciones), como el Power BI "Analisis Ampliaciones V2".
# Lo usan los alcances ampliaciones y comunicaciones (separados por unidad de negocio).
CASOS_AMPLIACIONES_ASIGNADO_A = int(os.getenv("CASOS_AMPLIACIONES_ASIGNADO_A") or "232")

# ---------- Servicio Tecnico ----------
# Casos asignados a "Servicio Tecnico" (tabla propia ind_servicio_tecnico_caso).
# Fecha de corte por fecha de creacion: conviene al menos un año de historia
# para medir la recurrencia por cliente.
SERVICIO_TECNICO_DESDE = date.fromisoformat(os.getenv("SERVICIO_TECNICO_DESDE") or "2025-01-01")
# Ids de supportcase.assigned separados por coma. Vacio = se buscan por nombre.
SERVICIO_TECNICO_ASIGNADO_A = (os.getenv("SERVICIO_TECNICO_ASIGNADO_A") or "").strip()
SERVICIO_TECNICO_ASIGNADO_NOMBRE = os.getenv("SERVICIO_TECNICO_ASIGNADO_NOMBRE") or "Servicio Técnico"
# Campo del caso con la categoria del formulario estructurado (ej. custevent_xx_categoria_st).
# Vacio = la categoria sale de palabras clave del comentario (app/fuentes/clasificacion_st.py).
SERVICIO_TECNICO_CAMPO_CATEGORIA = (os.getenv("SERVICIO_TECNICO_CAMPO_CATEGORIA") or "").strip()

# ---------- Posventa ----------
# Busqueda 2557: relevamientos "creado despues del 1/5/2025 23:59".
POSVENTA_RELEV_DESDE = date.fromisoformat(os.getenv("POSVENTA_RELEV_DESDE", "2025-05-02"))

# ---------- General ----------
ZONA_HORARIA = os.getenv("ZONA_HORARIA", "America/Argentina/Buenos_Aires")
MINUTOS_CORRIDA_COLGADA = int(os.getenv("MINUTOS_CORRIDA_COLGADA", "30"))
CORRIDAS_A_CONSERVAR = int(os.getenv("CORRIDAS_A_CONSERVAR", "40"))
MINUTOS_ESPERA_EN_CURSO = int(os.getenv("MINUTOS_ESPERA_EN_CURSO", "20"))

# Usuario tecnico de Supabase para la tarea programada (permiso editar en
# cada seccion indicadores-<area> que actualice).
INDICADORES_BOT_EMAIL = os.getenv("INDICADORES_BOT_EMAIL")
INDICADORES_BOT_PASSWORD = os.getenv("INDICADORES_BOT_PASSWORD")

# Capa comun (datos-comunes-api, Fase 2): la corrida programada le pide primero
# que traiga los presupuestos y OV modificados en NetSuite (app/capa_comun.py).
# URL interna de la red de Docker (http://<contenedor>:8000), no la publica.
# Vacia = no se pide. El usuario tecnico necesita editar en Datos comunes.
DATOS_COMUNES_API_URL = os.getenv("DATOS_COMUNES_API_URL", "").rstrip("/")
MINUTOS_ESPERA_CAPA_COMUN = int(os.getenv("MINUTOS_ESPERA_CAPA_COMUN", "5"))

ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
