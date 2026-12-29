# app/netsuite.py — Acceso a NetSuite por SuiteQL (API REST) para datos-comunes-api.
#
# Copia de la autenticacion y de suiteql() de informe-mkt-api (mismas
# funciones, sin la logica de oportunidades del Informe MKT).
#
# Autenticacion: OAuth 2.0 Client Credentials (M2M) con certificado. Integracion
# "SP Servicios internos M2M", rol SP WEB SERVICE INTEGRATION.
# El token M2M lo acepta la API REST (SuiteQL); los RESTlets de la cuenta lo
# rechazan con INVALID_LOGIN_ATTEMPT (probado el 01/10/2026).

import time
import uuid

import jwt
import requests

from app import config


SUBSIDIARIA = "S.P. SEGURIDAD PRIVADA S.A."


TAMANO_PAGINA = 1000


_token_cache = {"access_token": None, "expires_at": 0}


def _host_cuenta():
    # NetSuite usa la cuenta en minusculas y con "-" en vez de "_" en los dominios.
    return config.NETSUITE_ACCOUNT_ID.lower().replace("_", "-")


def _token_url():
    return f"https://{_host_cuenta()}.suitetalk.api.netsuite.com/services/rest/auth/oauth2/v1/token"


def _suiteql_url():
    return f"https://{_host_cuenta()}.suitetalk.api.netsuite.com/services/rest/query/v1/suiteql"


def _normalizar_pem(texto):
    """Reconstruye la clave PEM aunque llegue deformada desde una variable de
    entorno: con comillas, con "\\n" literales, en una sola linea, o con cortes
    y espacios agregados al copiarla desde la consola."""
    import re
    texto = texto.strip().strip('"').strip("'").replace("\\n", "\n").replace("\r", "")
    m = re.search(r"-----BEGIN ([A-Z ]+)-----(.*?)-----END \1-----", texto, re.S)
    if not m:
        raise RuntimeError("NETSUITE_PRIVATE_KEY no tiene el formato -----BEGIN ... PRIVATE KEY----- / -----END ...-----.")
    tipo, cuerpo = m.group(1), re.sub(r"[^A-Za-z0-9+/=]", "", m.group(2))
    lineas = [cuerpo[i:i + 64] for i in range(0, len(cuerpo), 64)]
    return f"-----BEGIN {tipo}-----\n" + "\n".join(lineas) + f"\n-----END {tipo}-----\n"


def _clave_privada():
    if config.NETSUITE_PRIVATE_KEY.strip():
        return _normalizar_pem(config.NETSUITE_PRIVATE_KEY)
    if config.NETSUITE_PRIVATE_KEY_PATH:
        with open(config.NETSUITE_PRIVATE_KEY_PATH, encoding="utf-8") as f:
            return f.read()
    raise RuntimeError("Falta NETSUITE_PRIVATE_KEY o NETSUITE_PRIVATE_KEY_PATH.")


def obtener_token():
    ahora = time.time()
    if _token_cache["access_token"] and ahora < _token_cache["expires_at"]:
        return _token_cache["access_token"]

    faltan = [n for n in ("NETSUITE_ACCOUNT_ID", "NETSUITE_CLIENT_ID", "NETSUITE_CERT_ID")
              if not getattr(config, n)]
    if faltan:
        raise RuntimeError(f"Falta configurar: {', '.join(faltan)}.")

    iat = int(ahora)
    assertion = jwt.encode(
        {
            "iss": config.NETSUITE_CLIENT_ID,
            "scope": ["rest_webservices"],
            "aud": _token_url(),
            "iat": iat,
            "exp": iat + 3000,  # NetSuite acepta como maximo 60 min
            "jti": str(uuid.uuid4()),
        },
        _clave_privada(),
        algorithm="PS256",
        headers={"kid": config.NETSUITE_CERT_ID, "typ": "JWT"},
    )
    resp = requests.post(
        _token_url(),
        data={
            "grant_type": "client_credentials",
            "client_assertion_type": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
            "client_assertion": assertion,
        },
        timeout=30,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"NetSuite no entrego token ({resp.status_code}): {resp.text[:300]}")
    data = resp.json()
    _token_cache["access_token"] = data["access_token"]
    # Para diagnostico: lo que devolvio NetSuite, sin el token.
    _token_cache["detalle"] = {k: v for k, v in data.items() if k != "access_token"}
    _token_cache["expires_at"] = ahora + int(data.get("expires_in", 3600)) - 60
    return _token_cache["access_token"]


# Reintentos cuando NetSuite rechaza por exceso de pedidos simultaneos (el
# limite de concurrencia se comparte entre todos los servicios y los dos
# ambientes) o falla la conexion. Misma regla que indicadores-api y
# clientes-api: espera de 2, 4, 8, 16 y 32 segundos (29/12/2026).
REINTENTOS = 5
ESPERA_BASE_SEG = 2
_ERRORES_REINTENTABLES = ("CONCURRENCY_LIMIT_EXCEEDED", "SSS_REQUEST_LIMIT_EXCEEDED", "REQUEST_LIMIT_EXCEEDED")


def _pedir_pagina(consulta, offset):
    """Una pagina de SuiteQL, con reintentos."""
    for intento in range(REINTENTOS + 1):
        try:
            resp = requests.post(
                _suiteql_url(),
                headers={
                    "Authorization": f"Bearer {obtener_token()}",
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "Prefer": "transient",
                },
                params={"limit": TAMANO_PAGINA, "offset": offset},
                json={"q": consulta},
                timeout=120,
            )
        except requests.RequestException as e:
            if intento == REINTENTOS:
                raise RuntimeError(f"SuiteQL sin respuesta: {e}") from e
            time.sleep(ESPERA_BASE_SEG * 2 ** intento)
            continue
        if resp.status_code == 200:
            return resp
        reintentable = (resp.status_code in (429, 502, 503, 504)
                        or any(e in resp.text for e in _ERRORES_REINTENTABLES))
        if not reintentable or intento == REINTENTOS:
            raise RuntimeError(f"SuiteQL respondio {resp.status_code}: {resp.text[:500]}")
        time.sleep(ESPERA_BASE_SEG * 2 ** intento)


def suiteql(consulta):
    """Ejecuta una consulta SuiteQL y devuelve todas las filas (pagina sola)."""
    filas, offset = [], 0
    while True:
        resp = _pedir_pagina(consulta, offset)
        data = resp.json()
        for item in data.get("items", []):
            item.pop("links", None)
            filas.append(item)
        if not data.get("hasMore"):
            return filas
        offset += TAMANO_PAGINA
