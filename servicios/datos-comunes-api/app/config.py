# app/config.py — Configuracion de datos-comunes-api.
# Todo sale de variables de entorno (Coolify). Nunca hardcodear claves aca.

import os

from dotenv import load_dotenv

load_dotenv()

# ---------- NetSuite (OAuth 2.0 Client Credentials / M2M) ----------
# Misma integracion que informe-mkt-api: "SP Servicios internos M2M".
NETSUITE_ACCOUNT_ID = os.getenv("NETSUITE_ACCOUNT_ID", "")
NETSUITE_CLIENT_ID = os.getenv("NETSUITE_CLIENT_ID")
NETSUITE_CERT_ID = os.getenv("NETSUITE_CERT_ID")
# Clave privada PEM: entera en una variable (saltos de linea como \n) o
# como ruta a un archivo montado (solo para correr desde la PC).
NETSUITE_PRIVATE_KEY = os.getenv("NETSUITE_PRIVATE_KEY", "").replace("\\n", "\n")
NETSUITE_PRIVATE_KEY_PATH = os.getenv("NETSUITE_PRIVATE_KEY_PATH")

# ---------- Supabase (web interna) ----------
# Anon key + access token del usuario (o del usuario tecnico). La autorizacion
# la dan las politicas RLS.
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY")

# ---------- Usuario tecnico (cargas largas y scripts desde la PC) ----------
# Si esta configurado, las cargas de presupuestos y OV que dispara un usuario
# siguen con este usuario (sesion nueva por tramo), asi no se cortan cuando
# vence la sesion de quien apreto el boton. Sin el, usan el token del usuario.
# Necesita permiso editar en Datos comunes (datos-comunes) o, mientras conviven,
# en Informes de MKT (politicas de las tablas ns_*, migracion 20261223_1600).
DATOS_BOT_EMAIL = os.getenv("DATOS_BOT_EMAIL")
DATOS_BOT_PASSWORD = os.getenv("DATOS_BOT_PASSWORD")

# ---------- Varios ----------
ZONA_HORARIA = os.getenv("ZONA_HORARIA", "America/Argentina/Buenos_Aires")
# Rango maximo de una actualizacion manual de articulos (dias).
MAX_DIAS_CONSULTA = int(os.getenv("MAX_DIAS_CONSULTA", "400"))

# ---------- CORS ----------
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
