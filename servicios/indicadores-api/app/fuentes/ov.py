# app/fuentes/ov.py — OV de productos de los casos de instalacion.
#
# Desde la Fase 2 de la reestructuracion de la base (entrega 2d, 28/12/2026)
# este servicio solo guarda la RELACION caso -> OV en la tabla comun
# ind_caso_ov (caso_id, ov_id, alcance). Los datos de la OV (numero, fecha,
# estado, monto, comodato, unidad comercial, presupuesto, oportunidad) y sus
# lineas con la clasificacion de articulos salen de la capa comun
# (ns_transaccion, ns_transaccion_linea, ns_articulo; las carga
# datos-comunes-api) por las vistas v_ind_caso_ov y v_ind_caso_ov_linea
# (migracion 20261228_1100). ind_caso_ov_linea y las columnas de datos de
# ind_caso_ov se borraron en la Fase 4 (migracion 20261228_1700).
#
# Cada fila guarda el alcance de su caso (instalaciones, ampliaciones,
# comunicaciones); el borrado de cada corrida se limita a su alcance.
#
# Vinculo caso -> OV, igual que el join "Transaccion" de las busquedas de caso:
#   - el campo "OV de productos" del caso (custevent_3k_ov_de_productos), y
#   - las OV con alguna linea cuya "Orden de instalacion" (custcol_3k_orden_instalacion)
#     es el caso (OV adicionales: ampliaciones del mismo trabajo, etc.).
# Solo ordenes de venta con tipo de orden de venta = 1 (productos), como las
# busquedas. Validado el 13/10/2026 contra la 2833: 520 de 528 pares caso-OV iguales.

import requests

from app import netsuite
from app import supabase_rest as sb

TABLA_OV = "ind_caso_ov"
VISTA_LINEA = "v_ind_caso_ov_linea"

# Se consulta por listas de ids (de a LOTE_IDS): unir en una sola consulta los
# casos con todas las lineas de transacciones tarda mas de un minuto; asi son
# unos segundos.
LOTE_IDS = 300


def _lotes(ids):
    ids = sorted(set(int(i) for i in ids))
    for i in range(0, len(ids), LOTE_IDS):
        yield ",".join(str(x) for x in ids[i:i + LOTE_IDS])


def _vinculos(caso_ids):
    """Pares (caso_id, transaccion_id) de los casos pedidos, de cualquier tipo de
    transaccion (despues se quedan solo las OV de productos)."""
    consultas = []
    for lote in _lotes(caso_ids):
        consultas.append(f"""
            SELECT sc.id AS caso_id, sc.custevent_3k_ov_de_productos AS tr_id
            FROM supportcase sc
            WHERE sc.id IN ({lote}) AND sc.custevent_3k_ov_de_productos IS NOT NULL
            ORDER BY sc.id
        """)
        consultas.append(f"""
            SELECT DISTINCT x.custcol_3k_orden_instalacion AS caso_id, x.transaction AS tr_id
            FROM transactionline x
            WHERE x.custcol_3k_orden_instalacion IN ({lote})
            ORDER BY x.custcol_3k_orden_instalacion, x.transaction
        """)
    return {(int(f["caso_id"]), int(f["tr_id"])) for f in netsuite.suiteql_unidas(consultas)}


def _ov_productos(tr_ids):
    """Ids de las transacciones que son OV de productos (tipo 1). Se consulta en
    NetSuite y no en la capa comun para que la relacion no dependa de que la
    capa ya tenga la OV (una OV nueva aparece en las vistas cuando la carga
    datos-comunes-api)."""
    return {int(f["ov_id"]) for f in netsuite.suiteql_unidas(f"""
            SELECT t.id AS ov_id
            FROM transaction t
            WHERE t.id IN ({lote})
              AND t.type = 'SalesOrd'
              AND t.custbody_3k_tipo_orden_de_venta = 1
            ORDER BY t.id
        """ for lote in _lotes(tr_ids))}


def traer(caso_ids, log, corrida_id=None, alcance="instalaciones", cache=None):
    """Filas de la relacion caso -> OV de productos para los casos pedidos.
    cache: se acepta por compatibilidad (ya no se usa)."""
    pares = _vinculos(caso_ids)
    ovs = _ov_productos(tr for _, tr in pares) if pares else set()
    pares = sorted((c, o) for c, o in pares if o in ovs)
    ahora = sb.ahora_iso()
    filas = [{"caso_id": c, "ov_id": o, "alcance": alcance, "corrida_id": corrida_id, "actualizado_en": ahora}
             for c, o in pares]
    log(f"NetSuite: {len(ovs)} OV de productos en {len(pares)} pares caso-OV "
        f"({len({c for c, _ in pares})} casos con OV). Los datos de la OV y sus lineas salen de la capa comun.")
    return filas


def guardar(token, filas, corrida_id, alcance="instalaciones"):
    """Upsert de la relacion y borrado de lo que ya no vino, solo dentro del alcance."""
    sb.upsert(token, TABLA_OV, filas, "caso_id,ov_id")
    sb.borrar_no_vistos(token, TABLA_OV, corrida_id, alcance)


def resumen_lineas(token, alcance, log):
    """(lineas de elementos, elementos instalados) del alcance, leidos de la
    vista v_ind_caso_ov_linea, para las estadisticas de la corrida. Si falla,
    (None, None): no corta la corrida."""
    try:
        filas, offset = [], 0
        while True:
            resp = sb._check(requests.get(sb._rest(VISTA_LINEA), headers=sb._h(token), timeout=60, params={
                "select": "cantidad", "alcance": f"eq.{alcance}", "es_elemento": "eq.true",
                "order": "caso_id,ov_id,linea_id", "limit": 1000, "offset": offset}), "leer elementos de la capa comun")
            lote = resp.json()
            filas.extend(lote)
            if len(lote) < 1000:
                break
            offset += 1000
        elementos = round(sum(f.get("cantidad") or 0 for f in filas))
        log(f"Capa comun: {len(filas)} lineas de elementos ({elementos} elementos instalados).")
        return len(filas), elementos
    except Exception as e:
        log(f"AVISO: no se pudieron leer los elementos de la capa comun ({str(e)[:200]}).")
        return None, None
