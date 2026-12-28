# app/job.py — Una corrida completa de actualizacion del informe MKT.
#
# Reemplaza los pasos manuales de Actualizacion_Informe_MKT.docx:
#   1. Descargar GHL (contactos por alta, oportunidades por actualizacion)
#   2-3. Cargar contacto/oportunidad en Supabase (upsert, igual que generar_sql.py)
#   (nuevo) Traer de NetSuite la busqueda "Oportunidades por vendedor" via RESTlet
#   (nuevo) Clientes de NetSuite de los contactos de GHL (Auditoria de la integracion)
#   5. Calcular el Resumen ejecutivo (misma logica que actualizar_resumen_ejecutivo.py)
#   6. Publicar: se guarda en informe_mkt_corrida y la pagina lo lee de ahi
# El paso 4 (analisis_mensual_mkt.py -> resumen.json / tablas_dinamicas.xlsx)
# no se publica en la web y queda como proceso manual para el informe completo.

import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

from app import acumulado, capa_comun, config, ghl, netsuite, resumen_ejecutivo, visitas
from app import supabase_rest as sb

logger = logging.getLogger("informe_mkt_job")

CF_ORIGEN = resumen_ejecutivo.CF_ORIGEN
CF_FORMA = resumen_ejecutivo.CF_FORMA
CF_INTERESADO = resumen_ejecutivo.CF_INTERESADO


def limites_del_rango(desde, hasta):
    """[inicio, fin_excl) en la zona horaria de Argentina."""
    tz = ZoneInfo(config.ZONA_HORARIA)
    inicio = datetime.combine(desde, time.min, tzinfo=tz)
    fin_excl = datetime.combine(hasta + timedelta(days=1), time.min, tzinfo=tz)
    return inicio, fin_excl


def _split_nombre(full_name):
    if not full_name:
        return None, None
    partes = full_name.strip().split(" ", 1)
    return (partes[0], None) if len(partes) == 1 else (partes[0], partes[1])


def cargar_en_supabase(token, contactos, oportunidades, log):
    """Mismo mapeo de columnas que Desarrollo/generar_sql.py, pero por PostgREST."""
    ahora = datetime.now(timezone.utc).isoformat()

    filas_contacto = []
    for c in contactos:
        cfs = c.get("customFields") or []
        filas_contacto.append({
            "ghl_contact_id": c.get("id"),
            "nombre": c.get("firstName"),
            "apellido": c.get("lastName"),
            "email": c.get("email"),
            "telefono": c.get("phone"),
            "origen_lead": resumen_ejecutivo.cf_value(cfs, CF_ORIGEN),
            "forma_contacto": resumen_ejecutivo.cf_value(cfs, CF_FORMA),
            "interesado_en": resumen_ejecutivo.cf_value(cfs, CF_INTERESADO),
            "vendedor_asignado": c.get("assignedTo"),
            "tags": c.get("tags") or [],
            "fecha_creacion_ghl": c.get("dateAdded"),
            "fecha_actualizacion_ghl": c.get("dateUpdated"),
            "sync_estado": "sincronizado",
            "sync_actualizado_en": ahora,
            "origen_ultimo_cambio": "ghl",
        })
    sb.upsert_contactos(token, filas_contacto)

    ids_cargados = {c.get("id") for c in contactos}
    stubs = {}
    for o in oportunidades:
        cid = o.get("contactId")
        embedded = o.get("contact") or {}
        if not cid or cid in ids_cargados or cid in stubs or not embedded:
            continue
        nombre, apellido = _split_nombre(embedded.get("name"))
        stubs[cid] = {
            "ghl_contact_id": cid,
            "nombre": nombre,
            "apellido": apellido,
            "email": embedded.get("email"),
            "telefono": embedded.get("phone"),
            "tags": embedded.get("tags") or [],
            "sync_estado": "pendiente",
            "sync_mensaje": (
                f"Reconstruido desde datos embebidos de la oportunidad {o.get('id')} "
                "(fuera del rango de contactos pedido a la API) -- completar con una carga de contactos mas amplia."
            ),
            "sync_actualizado_en": ahora,
            "origen_ultimo_cambio": "ghl",
        }
    sb.insertar_stubs(token, list(stubs.values()))

    mapa = sb.mapa_ids_contacto(token, [o.get("contactId") for o in oportunidades if o.get("contactId")])
    filas_opp, saltadas = [], 0
    for o in oportunidades:
        contacto_id = mapa.get(o.get("contactId"))
        if not contacto_id:
            saltadas += 1
            continue
        estado = o.get("status")
        filas_opp.append({
            "contacto_id": contacto_id,
            "ghl_opportunity_id": o.get("id"),
            "titulo": o.get("name"),
            "estado": estado,
            "monto": o.get("monetaryValue"),
            "pipeline_stage_id": o.get("pipelineStageId"),
            "fecha_creacion_ghl": o.get("createdAt"),
            "fecha_actualizacion_ghl": o.get("updatedAt"),
            "fecha_cierre": o.get("lastStatusChangeAt") if estado in ("won", "lost", "abandoned") else None,
            "sync_estado": "sincronizado",
            "sync_actualizado_en": ahora,
            "origen_ultimo_cambio": "ghl",
        })
    sb.upsert_oportunidades(token, filas_opp)
    log(f"Supabase: {len(filas_contacto)} contactos, {len(stubs)} stubs, {len(filas_opp)} oportunidades "
        f"cargadas ({saltadas} oportunidades sin contacto, salteadas).")


def contactos_previos(token, log):
    """CONTACTS anteriores para preservar los campos de conversacion: primero
    los HTML publicados (base historica), encima la ultima corrida OK."""
    previos = {}
    for url in config.INFORME_HTML_BASE_URLS:
        try:
            html = requests.get(url, timeout=60).text
            m = re.search(r'<script id="contacts-data" type="application/json">', html)
            if m:
                fin = html.find("</script>", m.end())
                for c in json.loads(html[m.end():fin]):
                    previos[c.get("contact_id")] = c
        except Exception as e:  # una base historica que falla no frena la corrida
            log(f"AVISO: no se pudo leer {url}: {e}")
    for c in sb.contactos_ultima_corrida_ok(token):
        previos[c.get("contact_id")] = c
    return list(previos.values())


class _Omitido(Exception):
    """Paso salteado a proposito en la actualizacion rapida."""


def ejecutar(corrida_id, token, desde, hasta, completa=True):
    """completa=False (actualizacion rapida, 19/11/2026): no descarga visitas,
    presupuestos ni clientes de NetSuite para la Auditoria. El bloque de visitas
    se arma con lo guardado por la ultima actualizacion completa (la automatica
    de las 16 hs o una manual con la casilla tildada)."""
    lineas = []

    def log(msg):
        logger.info(msg)
        lineas.append(f"{datetime.now(ZoneInfo(config.ZONA_HORARIA)).strftime('%H:%M:%S')} {msg}")

    def paso(nombre):
        log(f"== {nombre}")
        sb.actualizar_corrida(token, corrida_id, {"paso": nombre})

    try:
        inicio, fin_excl = limites_del_rango(desde, hasta)
        log(f"Rango: {desde} a {hasta} ({config.ZONA_HORARIA}).")
        # Vendedores de comision_vendedor (ghl_user_id, nombre_netsuite): sin
        # ellos el informe saldria con todos los vendedores en "Sin asignar".
        resumen_ejecutivo.cargar_vendedores(sb.leer_vendedores_comision(token))
        log(f"Vendedores: {len(resumen_ejecutivo.VENDEDOR_GHL_IDS)} con ID de GHL.")
        if not completa:
            log("Actualizacion rapida: sin visitas, presupuestos ni Auditoria (se usan los ultimos datos guardados).")

        paso("Descargando contactos de GHL")
        contactos = ghl.traer_contactos(inicio, fin_excl, log)

        # Las oportunidades de GHL (recorrer toda la cuenta, ~1 min) se bajan en
        # paralelo con NetSuite y los contactos por ID, que no dependen de ellas
        # (19/11/2026). El resultado se espera antes de completar los datos.
        pool = ThreadPoolExecutor(max_workers=1)
        futuro_opps = pool.submit(ghl.traer_oportunidades, inicio, fin_excl, log)
        pool.shutdown(wait=False)

        paso("Consultando NetSuite (y oportunidades de GHL en paralelo)")
        ventas_df = netsuite.traer_oportunidades(desde, hasta, log)

        # Visitas (citas de GHL) y presupuestos de NetSuite (08/10/2026). Si
        # fallan no frenan el informe: el Informe por vendedor muestra el aviso.
        advertencias = []
        citas = presupuestos = None
        error_visitas = None
        try:
            if not completa:
                raise _Omitido()
            paso("Descargando visitas de GHL")
            citas = ghl.traer_citas(inicio, fin_excl, log)
            # Presupuestos: desde la Fase 2 (entrega 2e, 28/12/2026) salen de la
            # capa comun. Primero se le pide a datos-comunes-api que traiga lo
            # modificado en NetSuite; si no puede, se usa lo que ya tiene.
            paso("Actualizando presupuestos de la capa comun")
            try:
                if not capa_comun.actualizar(token):
                    advertencias.append("No se pudo actualizar la capa comun antes de leer los presupuestos: "
                                        "pueden faltar los cambios de las ultimas horas.")
            except Exception as e:
                advertencias.append(f"No se pudo actualizar la capa comun antes de leer los presupuestos: {e}")
            paso("Leyendo presupuestos de la capa comun")
            ids_visitados = {c.get("contactId") for c in citas if visitas.es_concretada(c)}
            presupuestos = acumulado.leer_presupuestos(token, desde, hasta, ids_visitados)
            log(f"Capa comun: {len(presupuestos)} presupuestos (rango y posteriores de clientes visitados).")
        except _Omitido:
            pass
        except Exception as e:
            citas = presupuestos = None
            error_visitas = f"No se pudieron traer las visitas / presupuestos: {e}"
            advertencias.append(error_visitas)
            log(f"AVISO: {error_visitas}")

        # Contactos de las oportunidades de NetSuite que no vinieron en la descarga
        # por rango (contacto creado antes y sin movimiento en GHL en el rango):
        # se traen por ID para tener su origen, sus oportunidades y conversaciones.
        paso("Completando datos de GHL de las oportunidades de NetSuite")
        # Incluye el ID de GHL de la empresa matriz de los establecimientos
        # (subclientes), para tener las oportunidades de GHL de ese contacto.
        ids_ns = {str(x) for col in ("ID CLIENTE CRM", "ID CLIENTE CRM MATRIZ")
                  for x in ventas_df.get(col, []) if x is not None and str(x).strip() and str(x) != "nan"}
        ids_faltantes = sorted(ids_ns - {c.get("id") for c in contactos})
        extra = []
        if ids_faltantes:
            contactos = contactos + ghl.traer_contactos_por_id(ids_faltantes, log)
            # Se piden para todos los faltantes (sin esperar la descarga de
            # oportunidades); despues se dejan solo los de contactos sin
            # oportunidad en el rango, como antes.
            extra = ghl.traer_oportunidades_por_contacto(ids_faltantes, log)

        paso("Esperando las oportunidades de GHL")
        oportunidades = futuro_opps.result()
        if extra:
            ids_con_opp = {o.get("contactId") for o in oportunidades}
            vistas = {o.get("id") for o in oportunidades}
            oportunidades = oportunidades + [o for o in extra
                                             if o.get("contactId") not in ids_con_opp and o.get("id") not in vistas]

        # Clientes potenciales de NetSuite de los contactos de GHL de la corrida
        # (Auditoria de la seccion Integracion NetSuite <-> GHL). Si falla no
        # frena el informe: los contactos quedan "sin verificar".
        ns_verificado = False
        try:
            if not completa:
                raise _Omitido()
            paso("Consultando clientes potenciales en NetSuite")
            clientes_ns = netsuite.traer_clientes(desde, hasta, [c.get("id") for c in contactos], log)
            acumulado.guardar_clientes_ns(token, corrida_id, clientes_ns, log)
            ns_verificado = True
        except _Omitido:
            pass
        except Exception as e:
            # Suele ser que falta la migracion 23.
            advertencias.append(f"No se pudieron traer / guardar los clientes de NetSuite para la auditoria: {e}")
            log(f"AVISO: {advertencias[-1]}")

        paso("Cargando contactos y oportunidades en la base")
        try:
            cargar_en_supabase(token, contactos, oportunidades, log)
        except Exception as e:
            # No frena el informe (que se calcula con los datos en memoria),
            # pero queda registrado: suele ser falta de permiso "editar" en
            # integracion-ghl-ns para el usuario que apreto el boton.
            advertencias.append(f"No se pudo actualizar contacto/oportunidad en la base: {e}")
            log(f"AVISO: {advertencias[-1]}")

        paso("Calculando el informe")
        ahora = datetime.now(ZoneInfo(config.ZONA_HORARIA))
        datos_hasta = min(ahora, fin_excl - timedelta(seconds=1))
        resultado = resumen_ejecutivo.generar(
            contactos=contactos,
            oportunidades=oportunidades,
            ventas_df=ventas_df,
            old_contacts=contactos_previos(token, log),
            periodo_inicio=inicio,
            periodo_fin=fin_excl - timedelta(seconds=1),
            rango_label=f"{desde.strftime('%d/%m/%Y')} al {hasta.strftime('%d/%m/%Y')}",
            fecha_actualizacion=ahora.strftime("%d/%m/%Y %H:%M"),
        )
        if not completa:
            # Visitas y presupuestos de la ultima actualizacion completa. Los
            # dias que esa no cubrio salen en la nota "Sin visitas cargadas".
            bloque = acumulado.bloque_visitas(token, desde, hasta, inicio, fin_excl)
            bloque["rapida"] = True
        elif error_visitas:
            bloque = {"version": 1, "error": error_visitas}
        else:
            nombres = {c.get("id"): c for c in contactos if c.get("id")}
            faltan = {c.get("contactId") for c in citas if c.get("contactId")} - set(nombres)
            if faltan:
                try:
                    for f in sb.leer_por_ids(token, acumulado.T_CONTACTO, "id", faltan, "id,crudo", "leer contactos GHL"):
                        nombres[f["id"]] = f["crudo"]
                except Exception as e:  # solo es el nombre del cliente de la visita
                    log(f"AVISO: no se pudieron leer nombres de contactos visitados: {e}")
            bloque = visitas.generar(citas, presupuestos, nombres, desde, hasta)
        resultado["panel_html"] = visitas.incrustar(resultado["panel_html"], bloque)

        paso("Guardando los datos para consultas por rango")
        try:
            acumulado.guardar(token, corrida_id, desde, hasta, datos_hasta, contactos, oportunidades,
                              ventas_df, resultado["contacts"], log, ns_verificado=ns_verificado)
        except Exception as e:
            # El informe de esta actualizacion se guarda igual; lo que falla es
            # poder sumarla a otras (suele ser que falta la migracion 19).
            advertencias.append(f"No se pudieron guardar los datos para consultas por rango: {e}")
            log(f"AVISO: {advertencias[-1]}")
        if completa and not error_visitas:
            try:
                acumulado.guardar_visitas(token, corrida_id, desde, hasta, inicio, fin_excl, citas, log)
            except Exception as e:
                # Suele ser que falta la migracion 22.
                advertencias.append(f"No se pudieron guardar visitas / presupuestos para consultas por rango: {e}")
                log(f"AVISO: {advertencias[-1]}")

        stats = dict(resultado["stats"], advertencias=advertencias, netsuite_filas=len(ventas_df),
                     completa=completa)
        if completa and not error_visitas:
            stats.update(citas_ghl=len(citas), visitas_concretadas=len(bloque["visitas"]),
                         presupuestos_ns=sum(1 for p in bloque["presupuestos"] if p["en_periodo"]))
        log(f"Listo: {json.dumps(stats, ensure_ascii=False)}")

        sb.actualizar_corrida(token, corrida_id, {
            "estado": "ok",
            "paso": "Terminada",
            "mensaje": "; ".join(advertencias) or None,
            "datos_hasta": datos_hasta.isoformat(),
            "finalizado_en": datetime.now(timezone.utc).isoformat(),
            "stats": stats,
            "panel_resumen_html": resultado["panel_html"],
            "contacts": resultado["contacts"],
            "log": "\n".join(lineas),
        })
        try:
            borradas = sb.borrar_corridas_viejas(token, config.CORRIDAS_A_CONSERVAR)
            if borradas:
                logger.info("Historial: se borraron %s corridas viejas", borradas)
        except Exception:
            # No es grave: la corrida ya quedo OK. Suele ser que falta la migracion 18.
            logger.warning("No se pudo limpiar el historial de corridas", exc_info=True)
    except Exception as e:
        logger.exception("Fallo la corrida %s", corrida_id)
        log(f"ERROR: {e}")
        try:
            sb.actualizar_corrida(token, corrida_id, {
                "estado": "error",
                "mensaje": str(e)[:1000],
                "finalizado_en": datetime.now(timezone.utc).isoformat(),
                "log": "\n".join(lineas),
            })
        except Exception:
            logger.exception("Tampoco se pudo registrar el error de la corrida %s", corrida_id)
