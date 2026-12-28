# app/capa_comun.py — Pedido a datos-comunes-api antes de la corrida programada (copia de informe-mkt-api).
#
# Fase 2 de la reestructuracion de la base (23/12/2026): presupuestos y OV de
# productos tienen una sola copia en ns_transaccion / ns_transaccion_linea, que
# carga datos-comunes-api. No tiene tarea programada propia: la corrida
# programada de este servicio le pide primero que traiga lo modificado en
# NetSuite (POST /transacciones/actualizar) y espera a que termine.
#
# Si datos-comunes-api falla o no responde, Indicadores se actualiza igual
# (con lo que la capa ya tenga) y la tarea sale con error para que se vea
# en Coolify. Sin DATOS_COMUNES_API_URL no se pide nada.

import logging
import time

import requests

from app import config
from app import supabase_rest as sb

logger = logging.getLogger("indicadores_programada")

SEGUNDOS_ENTRE_CONSULTAS = 10


def _estado(token, sinc_id):
    resp = requests.get(sb._rest("ns_sincronizacion"), headers=sb._h(token), timeout=30,
                        params={"select": "estado,paso,mensaje", "id": f"eq.{sinc_id}"})
    filas = sb._check(resp, "leer el avance de la capa comun").json()
    return filas[0] if filas else {}


def _en_curso(token):
    resp = requests.get(sb._rest("ns_sincronizacion"), headers=sb._h(token), timeout=30,
                        params={"select": "id", "tipo": "eq.transacciones", "estado": "eq.en_curso",
                                "order": "iniciada_en.desc", "limit": 1})
    filas = sb._check(resp, "leer cargas de la capa comun en curso").json()
    return filas[0]["id"] if filas else None


def actualizar(token):
    """Pide la carga incremental y espera a que termine. True si termino OK
    (o si no hay URL configurada), False si fallo."""
    if not config.DATOS_COMUNES_API_URL:
        logger.info("Capa comun: sin DATOS_COMUNES_API_URL, no se pide la actualizacion de presupuestos y OV.")
        return True
    try:
        resp = requests.post(f"{config.DATOS_COMUNES_API_URL}/transacciones/actualizar",
                             headers={"Authorization": f"Bearer {token}"}, timeout=60)
    except requests.RequestException as e:
        logger.error("Capa comun: no se pudo contactar a datos-comunes-api (%s).", e)
        return False
    if resp.status_code == 202:
        sinc_id = resp.json().get("sincronizacion_id")
    elif resp.status_code == 409 and (sinc_id := _en_curso(token)):
        logger.info("Capa comun: ya hay una carga en curso (%s); se espera esa.", sinc_id)
    else:
        try:
            detalle = resp.json().get("detail")
        except ValueError:
            detalle = resp.text[:300]
        logger.error("Capa comun: datos-comunes-api respondio %s: %s", resp.status_code, detalle)
        return False

    logger.info("Capa comun: carga de presupuestos y OV %s iniciada.", sinc_id)
    limite = time.monotonic() + config.MINUTOS_ESPERA_CAPA_COMUN * 60
    while True:
        time.sleep(SEGUNDOS_ENTRE_CONSULTAS)
        estado = _estado(token, sinc_id)
        if estado.get("estado") == "ok":
            logger.info("Capa comun OK: %s", estado.get("mensaje"))
            return True
        if estado.get("estado") == "error":
            logger.error("Capa comun con error: %s", estado.get("mensaje"))
            return False
        if time.monotonic() >= limite:
            logger.error("Capa comun: la carga %s sigue en curso (%s) despues de %s minutos; se sigue sin esperarla.",
                         sinc_id, estado.get("paso"), config.MINUTOS_ESPERA_CAPA_COMUN)
            return False
