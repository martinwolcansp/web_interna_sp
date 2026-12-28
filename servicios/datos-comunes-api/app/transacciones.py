# app/transacciones.py — Presupuestos y OV de productos de NetSuite a la capa
# comun (ns_transaccion y ns_transaccion_linea). Fase 2 de la reestructuracion
# de la base, entrega 2b (23/12/2026; migracion 20261223_1600_datos_comunes_base).
#
# Una sola corrida a la vez (tipo "transacciones" en ns_sincronizacion), en
# uno de dos modos:
#   incremental  lo modificado en NetSuite (lastmodifieddate) desde la ultima
#                corrida correcta, menos 1 dia de margen. La pide la corrida
#                de las 16 hs de informe-mkt-api (POST /transacciones/actualizar).
#                No borra nada.
#   periodo      todo lo que tiene fecha en un rango: la carga inicial (de a
#                un anio desde 2022) y el boton "Recargar periodo". Ademas
#                borra lo guardado en el rango que ya no esta en NetSuite.
#                Se procesa en tramos de 3 meses (consulta, lineas, guardado).
#
# Mismo filtro que app/articulos.py: presupuestos (Estimate) y OV (SalesOrd)
# de PRODUCTOS, PRODUCTOS y ABONOS o sin tipo, de S.P. SEGURIDAD PRIVADA S.A.,
# con fecha desde el 01/01/2022. Las lineas se traen con la misma funcion.
#
# Ademas de lo que ya cargaba articulos.py, completa las columnas de la
# migracion 20261223_1600, que hoy cada modulo calcula por su cuenta:
#   unidad_negocio           clase de la linea principal, nombre completo
#   unidad_comercial         la de la transaccion; si no tiene, la del
#                            presupuesto de origen (OV); si no, la de la
#                            oportunidad (del presupuesto o de la OV). Es la
#                            regla de indicadores-api (app/fuentes/ov.py).
#   unidad_comercial_origen  ov | presupuesto | oportunidad: de que
#                            transaccion salio (en un presupuesto, el valor
#                            propio es "presupuesto")
#   categoria                custbody_3k_categoria, con la misma regla
#   titulo                   titulo de la transaccion
#   oportunidad              nombre de la oportunidad (migracion 20261228_1100,
#                            entrega 2d: lo muestran las paginas de Indicadores)
#   cliente_codigo           codigo de la entidad (entityid, ej. C01277;
#                            migracion 20261228_1500, entrega 2e: Informe MKT)
# vigente la calcula la base a partir del estado.

from collections import Counter
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import requests

from app import config, netsuite
from app import supabase_rest as sb
from app.articulos import _avance, _int, _lotes, _num, _post, _si, es_ov_productos, traer_lineas

TIPO = "transacciones"
DESDE_MINIMO = date(2022, 1, 1)       # migracion a ByKom; igual que Clientes
MARGEN_INCREMENTAL = timedelta(days=1)
DIAS_AVISO = 60                       # incremental desde hace mas de esto: aviso
TRAMO_MESES = 3
# Una recarga de un anio tarda 3 a 5 minutos: si sigue "en curso" despues de
# esto, el servicio se corto a mitad (reinicio, sesion vencida) y se cierra.
MINUTOS_COLGADA = 20

ORIGEN_PROPIO = {"SalesOrd": "ov", "Estimate": "presupuesto"}

# La unidad de negocio esta en la linea principal (transaction no tiene class).
# El nombre completo ("Alarmas : Nuevas") sale de classification, que requiere
# el permiso "Clases" en el rol; si no, BUILTIN.DF da solo la ultima parte.
_VARIANTES = [("completa", True), ("sin nombre completo de la clase", False)]


def _texto(v):
    s = " ".join(str(v or "").split())
    return s or None


def _sql(condicion, clase_completa):
    unidad = "cl.fullname" if clase_completa else "BUILTIN.DF(tm.class)"
    join_clase = "LEFT JOIN classification cl ON cl.id = tm.class" if clase_completa else ""
    return f"""
        SELECT
            t.id                                            AS id,
            t.type                                          AS tipo,
            t.tranid                                        AS numero,
            TO_CHAR(t.trandate, 'YYYY-MM-DD')               AS fecha,
            BUILTIN.DF(t.status)                            AS estado,
            BUILTIN.DF(t.custbody_3k_tipo_orden_de_venta)   AS tipo_ov,
            t.custbody_3k_comodato                          AS comodato,
            t.custbody_3k_trans_orig_ov                     AS presupuesto_origen_id,
            t.opportunity                                   AS oportunidad_id,
            BUILTIN.DF(t.opportunity)                       AS oportunidad,
            c.id                                            AS cliente_id,
            c.entityid                                      AS cliente_codigo,
            NVL(c.companyname, c.altname)                   AS cliente,
            c.custentity_ghl_contact_id                     AS id_cliente_crm,
            BUILTIN.DF(t.employee)                          AS representante,
            t.foreigntotal                                  AS total,
            TO_CHAR(t.lastmodifieddate, 'YYYY-MM-DD HH24:MI:SS') AS modificado_en,
            BUILTIN.DF(tm.subsidiary)                       AS subsidiaria,
            {unidad}                                        AS unidad_negocio,
            BUILTIN.DF(t.custbody_mw_sp_unidad_comercial)   AS uc,
            BUILTIN.DF(t.custbody_3k_categoria)             AS categoria,
            t.title                                         AS titulo
        FROM transaction t
        INNER JOIN transactionline tm ON tm.transaction = t.id AND tm.mainline = 'T'
        {join_clase}
        LEFT JOIN customer c ON c.id = t.entity
        WHERE (t.type = 'Estimate' OR (t.type = 'SalesOrd' AND
               (t.custbody_3k_tipo_orden_de_venta IS NULL OR
                UPPER(BUILTIN.DF(t.custbody_3k_tipo_orden_de_venta)) LIKE '%PRODUCTOS%')))
          AND t.trandate >= TO_DATE('{DESDE_MINIMO.isoformat()}', 'YYYY-MM-DD')
          AND {condicion}
        ORDER BY t.id
    """


def _condicion_periodo(desde, hasta):
    return (f"t.trandate BETWEEN TO_DATE('{desde.isoformat()}', 'YYYY-MM-DD') "
            f"AND TO_DATE('{hasta.isoformat()}', 'YYYY-MM-DD')")


def _condicion_modificado(marca):
    return f"t.lastmodifieddate >= TO_DATE('{marca:%Y-%m-%d %H:%M:%S}', 'YYYY-MM-DD HH24:MI:SS')"


def traer_encabezados(condicion, log):
    """[{fila de ns_transaccion}] que cumplen la condicion, con los campos
    propios de unidad comercial y categoria en _uc / _cat (se resuelven aparte)."""
    filas = None
    for i, (nombre, completa) in enumerate(_VARIANTES):
        try:
            filas = netsuite.suiteql(_sql(condicion, completa))
            if i:
                log(f"AVISO: presupuestos y OV con la consulta {nombre}.")
            break
        except RuntimeError as e:
            if i == len(_VARIANTES) - 1:
                raise RuntimeError(f"No se pudieron leer presupuestos y OV de NetSuite: {str(e)[-400:]}")
            log(f"AVISO: NetSuite rechazo la consulta {nombre}: {str(e)[-200:]}")
    salida = []
    for f in filas:
        if not str(f.get("subsidiaria") or "").strip().endswith(netsuite.SUBSIDIARIA):
            continue
        es_ov = f.get("tipo") == "SalesOrd"
        if es_ov and not es_ov_productos(f.get("tipo_ov")):
            continue
        salida.append({
            "id": _int(f["id"]),
            "tipo": f.get("tipo"),
            "numero": f.get("numero"),
            "fecha": f.get("fecha"),
            "estado": f.get("estado"),
            "tipo_ov": f.get("tipo_ov") if es_ov else None,
            "comodato": _si(f.get("comodato")),
            "oportunidad_id": _int(f.get("oportunidad_id")),
            "oportunidad": _texto(f.get("oportunidad")),
            "presupuesto_origen_id": _int(f.get("presupuesto_origen_id")) if es_ov else None,
            "cliente_id": _int(f.get("cliente_id")),
            "cliente_codigo": _texto(f.get("cliente_codigo")),
            "cliente": f.get("cliente"),
            "id_cliente_crm": f.get("id_cliente_crm"),
            "representante": _texto(f.get("representante")),
            "total": _num(f.get("total")),
            "modificado_en": f.get("modificado_en"),
            "unidad_negocio": _texto(f.get("unidad_negocio")),
            "titulo": _texto(f.get("titulo")),
            "_uc": _texto(f.get("uc")),
            "_cat": _texto(f.get("categoria")),
        })
    log(f"NetSuite: {sum(1 for f in salida if f['tipo'] == 'Estimate')} presupuestos y "
        f"{sum(1 for f in salida if f['tipo'] == 'SalesOrd')} OV de productos.")
    return salida


def _por_id(sql_lote, ids):
    """{id: fila} consultando de a lotes de ids."""
    salida = {}
    for lote in _lotes(ids):
        for f in netsuite.suiteql(sql_lote.format(lote=lote)):
            salida[_int(f["id"])] = f
    return salida


def resolver(encabezados, log):
    """Completa unidad_comercial, unidad_comercial_origen y categoria con la
    regla unica: la propia; si no, la del presupuesto de origen (solo OV); si
    no, la de la oportunidad del presupuesto o, si no tiene, la de la OV."""
    propios = {f["id"]: {"uc": f["_uc"], "cat": f["_cat"], "op": f["oportunidad_id"]}
               for f in encabezados if f["tipo"] == "Estimate"}
    incompletos = [f for f in encabezados if not (f["_uc"] and f["_cat"])]

    # Presupuestos de origen que no vinieron en esta tanda.
    faltan = {f["presupuesto_origen_id"] for f in incompletos
              if f["tipo"] == "SalesOrd" and f["presupuesto_origen_id"]} - set(propios)
    for i, f in _por_id("""
            SELECT e.id AS id, e.opportunity AS oportunidad_id,
                   BUILTIN.DF(e.custbody_mw_sp_unidad_comercial) AS uc,
                   BUILTIN.DF(e.custbody_3k_categoria) AS categoria
            FROM transaction e
            WHERE e.id IN ({lote})
            ORDER BY e.id""", faltan).items():
        propios[i] = {"uc": _texto(f.get("uc")), "cat": _texto(f.get("categoria")),
                      "op": _int(f.get("oportunidad_id"))}

    def cadena(f):
        p = propios.get(f["presupuesto_origen_id"]) if f["tipo"] == "SalesOrd" else None
        ops = [x for x in ((p or {}).get("op"), f["oportunidad_id"]) if x]
        return p, ops

    op_ids = set()
    for f in incompletos:
        op_ids.update(cadena(f)[1])
    oportunidades = {i: {"uc": _texto(f.get("uc")), "cat": _texto(f.get("categoria"))}
                     for i, f in _por_id("""
            SELECT o.id AS id,
                   BUILTIN.DF(o.custbody_mw_sp_unidad_comercial) AS uc,
                   BUILTIN.DF(o.custbody_3k_categoria) AS categoria
            FROM transaction o
            WHERE o.id IN ({lote})
            ORDER BY o.id""", op_ids).items()}

    origenes = Counter()
    for f in encabezados:
        p, ops = cadena(f)
        fuentes = [({"uc": f["_uc"], "cat": f["_cat"]}, ORIGEN_PROPIO[f["tipo"]])]
        if p:
            fuentes.append((p, "presupuesto"))
        fuentes += [(oportunidades.get(o, {}), "oportunidad") for o in ops]
        uc, origen = next(((x.get("uc"), o) for x, o in fuentes if x.get("uc")), (None, None))
        f["unidad_comercial"], f["unidad_comercial_origen"] = uc, origen
        f["categoria"] = next((x.get("cat") for x, _ in fuentes if x.get("cat")), None)
        origenes[origen or "sin dato"] += 1
    log(f"Unidad comercial por origen: {dict(origenes)} "
        f"({len(faltan)} presupuestos y {len(op_ids)} oportunidades consultados aparte).")


# ------------------------------------------------------------ Supabase

def _limpias(encabezados, sinc_id, ahora):
    return [dict({k: v for k, v in f.items() if not k.startswith("_")},
                 sincronizacion_id=sinc_id, actualizado_en=ahora) for f in encabezados]


def guardar(token, encabezados, lineas, sinc_id, log, rango=None):
    """Upsert de encabezados y reemplazo de las lineas de cada transaccion
    traida. Con rango (desde, hasta): borra ademas las transacciones guardadas
    con fecha en el rango que no vinieron. Devuelve cuantas borro."""
    ahora = datetime.now(ZoneInfo("UTC")).isoformat()
    ids = {f["id"] for f in encabezados}
    sobran = []
    if rango:
        desde, hasta = rango
        guardadas = sb.leer_todo(token, "ns_transaccion",
                                 {"select": "id", "tipo": "in.(Estimate,SalesOrd)",
                                  "and": f"(fecha.gte.{desde.isoformat()},fecha.lte.{hasta.isoformat()})"},
                                 "leer transacciones guardadas")
        sobran = sorted({int(f["id"]) for f in guardadas} - ids)
        for i in range(0, len(sobran), 100):
            # Las lineas se borran solas (FK con cascade).
            sb.borrar(token, "ns_transaccion", {"id": f"in.({','.join(str(x) for x in sobran[i:i + 100])})"},
                      "borrar transacciones que ya no estan")
    if encabezados:
        sb.upsert(token, "ns_transaccion", _limpias(encabezados, sinc_id, ahora), "id")
    lista = sorted(ids)
    for i in range(0, len(lista), 100):
        sb.borrar(token, "ns_transaccion_linea",
                  {"transaccion_id": f"in.({','.join(str(x) for x in lista[i:i + 100])})"},
                  "borrar lineas anteriores")
    if lineas:
        sb.upsert(token, "ns_transaccion_linea", lineas, "transaccion_id,linea_id")
    log(f"Supabase: {len(encabezados)} transacciones y {len(lineas)} lineas guardadas"
        + (f"; {len(sobran)} borradas porque ya no estan en NetSuite." if rango else "."))
    return len(sobran)


def ultima_correcta(token):
    """iniciada_en (datetime) de la ultima corrida de transacciones que termino bien, o None."""
    resp = requests.get(sb._rest("ns_sincronizacion"), headers=sb._h(token), timeout=30, params={
        "select": "iniciada_en", "tipo": f"eq.{TIPO}", "estado": "eq.ok",
        "order": "iniciada_en.desc", "limit": 1})
    filas = sb._check(resp, "leer la ultima carga de transacciones").json()
    if not filas:
        return None
    return datetime.fromisoformat(filas[0]["iniciada_en"].replace("Z", "+00:00"))


def crear_sincronizacion(token, modo, desde, hasta, solicitado_por=None):
    """Fila nueva en ns_sincronizacion, o None si ya hay una corrida de
    transacciones en curso (indice unico por tipo en curso)."""
    limite = datetime.now(ZoneInfo("UTC")).timestamp() - MINUTOS_COLGADA * 60
    for f in sb.leer_todo(token, "ns_sincronizacion",
                          {"select": "id,iniciada_en", "tipo": f"eq.{TIPO}", "estado": "eq.en_curso"},
                          "leer cargas de transacciones en curso"):
        inicio = datetime.fromisoformat(f["iniciada_en"].replace("Z", "+00:00")).timestamp()
        if inicio < limite:
            sb.actualizar(token, "ns_sincronizacion", {"id": f"eq.{f['id']}"},
                          {"estado": "error", "mensaje": f"Quedo colgada (mas de {MINUTOS_COLGADA} minutos) y se cerro.",
                           "finalizada_en": datetime.now(ZoneInfo("UTC")).isoformat()},
                          "cerrar carga colgada")
    return _post(token, "ns_sincronizacion", {
        "tipo": TIPO, "desde": desde.isoformat() if desde else None, "hasta": hasta.isoformat() if hasta else None,
        "estado": "en_curso", "paso": "Iniciando", "solicitado_por": solicitado_por,
        "detalle": {"modo": modo}})


# ------------------------------------------------------------- corrida

def tramos(desde, hasta):
    """[(desde, hasta)] de TRAMO_MESES meses calendario que cubren el rango."""
    salida, d = [], desde
    while d <= hasta:
        m = d.month - 1 + TRAMO_MESES
        fin = date(d.year + m // 12, m % 12 + 1, 1) - timedelta(days=1)
        salida.append((d, min(fin, hasta)))
        d = min(fin, hasta) + timedelta(days=1)
    return salida


def ejecutar(token, modo, desde=None, hasta=None, log=print, sinc_id=None, simular=False, marca=None,
             renovar_token=None):
    """Trae de NetSuite y, salvo simular=True, guarda. modo: "incremental" o
    "periodo" (con desde y hasta). marca: solo incremental; si no viene, sale
    de la ultima corrida correcta. renovar_token: funcion que devuelve un token
    nuevo; si viene, se pide uno al empezar cada tramo (el access token de
    Supabase vence a la hora y una recarga larga lo puede pasar). Devuelve el
    detalle."""
    detalle = {"modo": modo}
    avisos = []
    try:
        if modo == "incremental":
            if marca is None:
                ultima = ultima_correcta(token) if token else None
                if ultima is None:
                    raise RuntimeError("No hay ninguna carga de transacciones terminada: falta la carga inicial "
                                       "(Recargar periodo, de a un anio desde 2022).")
                marca = ultima.astimezone(ZoneInfo(config.ZONA_HORARIA)).replace(tzinfo=None) \
                    - MARGEN_INCREMENTAL
            detalle["modificado_desde"] = marca.isoformat(sep=" ", timespec="minutes")
            if (datetime.now() - marca).days > DIAS_AVISO:
                avisos.append(f"La ultima carga correcta es de hace mas de {DIAS_AVISO} dias.")
            partes = [("Cambios", _condicion_modificado(marca), None)]
        elif modo == "periodo":
            if not desde or not hasta or desde > hasta:
                raise RuntimeError("Rango de fechas invalido.")
            desde = max(desde, DESDE_MINIMO)
            detalle.update({"desde": desde.isoformat(), "hasta": hasta.isoformat()})
            lista = tramos(desde, hasta)
            partes = [(f"Tramo {n} de {len(lista)} ({a:%d/%m/%Y} a {b:%d/%m/%Y})", _condicion_periodo(a, b), (a, b))
                      for n, (a, b) in enumerate(lista, 1)]
        else:
            raise RuntimeError(f"Modo desconocido: {modo}")

        totales = Counter()
        todas_trans, todas_lineas = [], []
        for nombre, condicion, rango in partes:
            if renovar_token and not simular:
                token = renovar_token()
            _avance(token, sinc_id, paso=f"{nombre}: presupuestos y OV")
            log(f"--- {nombre}")
            encabezados = traer_encabezados(condicion, log)
            resolver(encabezados, log)
            _avance(token, sinc_id, paso=f"{nombre}: lineas")
            lineas = traer_lineas([f["id"] for f in encabezados], log) if encabezados else []
            totales["presupuestos"] += sum(1 for f in encabezados if f["tipo"] == "Estimate")
            totales["ov_productos"] += sum(1 for f in encabezados if f["tipo"] == "SalesOrd")
            totales["lineas"] += len(lineas)
            totales["sin_unidad_comercial"] += sum(1 for f in encabezados if not f["unidad_comercial"])
            if simular:
                todas_trans += encabezados
                todas_lineas += lineas
                continue
            _avance(token, sinc_id, paso=f"{nombre}: guardando")
            totales["borradas"] += guardar(token, encabezados, lineas, sinc_id, log, rango)

        detalle.update(totales)
        if avisos:
            detalle["avisos"] = avisos
        mensaje = (f"{totales['presupuestos']} presupuestos, {totales['ov_productos']} OV de productos, "
                   f"{totales['lineas']} lineas" + (f", {totales['borradas']} borradas" if totales["borradas"] else "")
                   + "." + ("".join(" AVISO: " + a for a in avisos)))
        log(mensaje)
        if simular:
            log("SIMULACION: no se guardo nada.")
            return {"detalle": detalle, "transacciones": todas_trans, "lineas": todas_lineas}
        _avance(token, sinc_id, estado="ok", paso="Terminada", detalle=detalle, mensaje=mensaje,
                finalizada_en=datetime.now(ZoneInfo("UTC")).isoformat())
        return {"detalle": detalle}
    except Exception as e:
        log(f"ERROR: {e}")
        try:
            if renovar_token and not simular:
                token = renovar_token()
            _avance(token, sinc_id, estado="error", mensaje=str(e)[:1000], detalle=detalle,
                    finalizada_en=datetime.now(ZoneInfo("UTC")).isoformat())
        except Exception:
            pass
        raise
