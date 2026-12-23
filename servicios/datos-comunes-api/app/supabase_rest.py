# app/supabase_rest.py — Acceso a Supabase (PostgREST) de la web interna.
#
# Copia de las funciones genericas de informe-mkt-api. NO se usa service_role:
# todo va con la anon key + el access token del usuario que apreto el boton
# (o del usuario tecnico de las cargas programadas), asi las politicas RLS
# deciden que puede escribir cada uno.

import requests

from app import config


TAMANO_LOTE = 200


def _h(token, prefer=None):
    h = {
        "apikey": config.SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        h["Prefer"] = prefer
    return h


def _rest(tabla):
    return f"{config.SUPABASE_URL}/rest/v1/{tabla}"


def _check(resp, que):
    if resp.status_code not in (200, 201, 204):
        raise RuntimeError(f"Supabase {que}: {resp.status_code} {resp.text[:300]}")
    return resp


def iniciar_sesion(email, password):
    """Login con email y contrasena (usuario tecnico de la corrida programada).
    Devuelve el access token, que se usa igual que el del usuario que aprieta el boton."""
    resp = requests.post(
        f"{config.SUPABASE_URL}/auth/v1/token",
        headers={"apikey": config.SUPABASE_ANON_KEY, "Content-Type": "application/json"},
        params={"grant_type": "password"},
        json={"email": email, "password": password},
        timeout=15,
    )
    _check(resp, "iniciar sesion del usuario tecnico")
    return resp.json()["access_token"]


def verificar_usuario(token):
    resp = requests.get(
        f"{config.SUPABASE_URL}/auth/v1/user",
        headers={"apikey": config.SUPABASE_ANON_KEY, "Authorization": f"Bearer {token}"},
        timeout=15,
    )
    return resp.json() if resp.status_code == 200 else None


def tiene_permiso(token, seccion, nivel):
    resp = requests.post(
        _rest("rpc/fn_tiene_permiso"),
        headers=_h(token),
        json={"p_seccion_id": seccion, "p_nivel": nivel},
        timeout=15,
    )
    return resp.status_code == 200 and resp.json() is True


def _sin_nan(valor):
    """JSON no admite NaN/Infinity: se guardan como null (red de seguridad)."""
    import math
    if isinstance(valor, float) and (math.isnan(valor) or math.isinf(valor)):
        return None
    if isinstance(valor, dict):
        return {k: _sin_nan(v) for k, v in valor.items()}
    if isinstance(valor, (list, tuple)):
        return [_sin_nan(v) for v in valor]
    return valor


def _post_lotes(token, tabla, filas, on_conflict, resolucion):
    filas = _sin_nan(filas)
    for i in range(0, len(filas), TAMANO_LOTE):
        _check(requests.post(
            _rest(tabla),
            headers=_h(token, f"resolution={resolucion},return=minimal"),
            params={"on_conflict": on_conflict},
            json=filas[i:i + TAMANO_LOTE],
            timeout=60,
        ), f"upsert {tabla}")


def upsert(token, tabla, filas, on_conflict):
    _post_lotes(token, tabla, filas, on_conflict, "merge-duplicates")


def borrar(token, tabla, params, que):
    _check(requests.delete(_rest(tabla), headers=_h(token, "return=minimal"), params=params, timeout=60), que)


def leer_todo(token, tabla, params, que, pagina=1000):
    """GET paginado (PostgREST corta en 1000 filas por pedido)."""
    filas, offset = [], 0
    while True:
        p = dict(params, limit=pagina, offset=offset)
        lote = _check(requests.get(_rest(tabla), headers=_h(token), params=p, timeout=60), que).json()
        filas.extend(lote)
        if len(lote) < pagina:
            return filas
        offset += pagina


def actualizar(token, tabla, params, cambios, que):
    """PATCH por filtro (ej. marcar dias con visitas cargadas)."""
    _check(requests.patch(_rest(tabla), headers=_h(token, "return=minimal"), params=params,
                          json=_sin_nan(cambios), timeout=60), que)
