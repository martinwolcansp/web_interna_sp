# app/main.py — datos-comunes-api: carga de NetSuite a la capa comun de la base.
#
# Unico servicio que trae de NetSuite las transacciones que usan varios
# modulos de la web interna (Fase 2 de la reestructuracion de la base).
#
# GET  /health
# POST /articulos/actualizar {desde, hasta}
#   Actualizacion manual de articulos, lista de precios, presupuestos y OV de
#   productos (app/articulos.py, migracion 48). La llama el boton
#   "Actualizar articulos" de pages/informes-mkt/actualizable.html con el
#   access token de Supabase del usuario. Permiso: editar en Informes de MKT.
#   Hasta el 23/12/2026 estaba en informe-mkt-api (entrega 2a: se movio igual).
#
# POST /transacciones/actualizar
#   Presupuestos y OV de productos modificados en NetSuite desde la ultima
#   carga correcta (app/transacciones.py, modo incremental). La pide la corrida
#   de las 16 hs de informe-mkt-api con su usuario tecnico, y el boton
#   "Traer cambios". Permiso: editar en Datos comunes.
# POST /transacciones/recargar {desde, hasta}
#   Recarga todo lo que tiene fecha en el rango y borra lo que ya no esta en
#   NetSuite (carga inicial de a un anio desde 2022 y boton "Recargar periodo").
#   Permiso: editar en Datos comunes.
# Las dos responden enseguida con el id de ns_sincronizacion y siguen en segundo
# plano; el avance se lee de esa tabla. Una sola carga de transacciones a la vez.

import logging
from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import articulos, config, transacciones
from app import supabase_rest as sb

logging.basicConfig(level=logging.INFO, format="%(levelname)s:%(name)s:%(message)s")
logger = logging.getLogger("datos_comunes_api")

app = FastAPI(title="datos-comunes-api")
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS or ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class PedidoRango(BaseModel):
    desde: date
    hasta: date


@app.get("/health")
def health():
    return {"status": "ok"}


def _token_valido(authorization):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Falta el header Authorization: Bearer <token de Supabase del usuario>")
    token = authorization.split(" ", 1)[1].strip()
    if not sb.verificar_usuario(token):
        raise HTTPException(401, "La sesion no es valida o vencio. Volve a ingresar a la web interna.")
    return token


@app.post("/articulos/actualizar", status_code=202)
def actualizar_articulos(pedido: PedidoRango, background: BackgroundTasks, authorization: str = Header(None)):
    # Cualquier error inesperado sale como HTTPException: asi la respuesta pasa
    # por el middleware de CORS y el navegador muestra el mensaje real.
    try:
        token = _token_valido(authorization)
        if not sb.tiene_permiso(token, "informes-mkt", "editar"):
            raise HTTPException(403, "Tu usuario no tiene permiso para actualizar los articulos (editar en Informes de MKT).")
        hoy = datetime.now(ZoneInfo(config.ZONA_HORARIA)).date()
        if pedido.desde > pedido.hasta:
            raise HTTPException(422, "La fecha 'desde' no puede ser posterior a 'hasta'.")
        if pedido.hasta > hoy:
            raise HTTPException(422, "La fecha 'hasta' no puede ser posterior a hoy.")
        if (pedido.hasta - pedido.desde).days + 1 > config.MAX_DIAS_CONSULTA:
            raise HTTPException(422, f"El rango no puede superar {config.MAX_DIAS_CONSULTA} dias.")
        usuario = sb.verificar_usuario(token) or {}
        sinc = articulos.crear_sincronizacion(token, pedido.desde, pedido.hasta, usuario.get("email"))
        if not sinc:
            raise HTTPException(409, "Ya hay una actualizacion de articulos en curso.")

        def tarea():
            try:
                articulos.ejecutar(token, pedido.desde, pedido.hasta, log=logger.info, sinc_id=sinc["id"])
            except Exception:
                logger.exception("Error en la actualizacion de articulos %s", sinc["id"])

        background.add_task(tarea)
        return {"sincronizacion_id": sinc["id"], "estado": "en_curso"}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Error al iniciar la actualizacion de articulos")
        raise HTTPException(500, f"Error interno al iniciar la actualizacion de articulos: {e}")


SECCION_DATOS = "datos-comunes"


def _iniciar_transacciones(authorization, background, modo, desde=None, hasta=None):
    token = _token_valido(authorization)
    if not sb.tiene_permiso(token, SECCION_DATOS, "editar"):
        raise HTTPException(403, "Tu usuario no tiene permiso para actualizar presupuestos y OV (editar en Datos comunes).")
    marca = None
    if modo == "incremental":
        ultima = transacciones.ultima_correcta(token)
        if ultima is None:
            raise HTTPException(409, "Todavia no se hizo la carga inicial de presupuestos y OV: usar Recargar periodo, "
                                     "de a un anio desde 2022.")
        marca = (ultima.astimezone(ZoneInfo(config.ZONA_HORARIA)).replace(tzinfo=None)
                 - transacciones.MARGEN_INCREMENTAL)
        desde, hasta = marca.date(), datetime.now(ZoneInfo(config.ZONA_HORARIA)).date()
    usuario = sb.verificar_usuario(token) or {}
    sinc = transacciones.crear_sincronizacion(token, modo, desde, hasta, usuario.get("email"))
    if not sinc:
        raise HTTPException(409, "Ya hay una carga de presupuestos y OV en curso.")

    # La carga sigue en segundo plano y puede durar mas que la sesion del
    # usuario (el token vence a la hora de emitido). Si el servicio tiene usuario
    # tecnico, la hace con el, con una sesion nueva por tramo.
    renovar = None
    if config.DATOS_BOT_EMAIL and config.DATOS_BOT_PASSWORD:
        def renovar():
            return sb.iniciar_sesion(config.DATOS_BOT_EMAIL, config.DATOS_BOT_PASSWORD)

    def tarea():
        try:
            transacciones.ejecutar(token, modo, desde, hasta, log=logger.info, sinc_id=sinc["id"], marca=marca,
                                   renovar_token=renovar)
        except Exception:
            logger.exception("Error en la carga de transacciones %s", sinc["id"])

    background.add_task(tarea)
    return {"sincronizacion_id": sinc["id"], "estado": "en_curso"}


@app.post("/transacciones/actualizar", status_code=202)
def actualizar_transacciones(background: BackgroundTasks, authorization: str = Header(None)):
    try:
        return _iniciar_transacciones(authorization, background, "incremental")
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Error al iniciar la carga incremental de transacciones")
        raise HTTPException(500, f"Error interno al iniciar la carga de presupuestos y OV: {e}")


@app.post("/transacciones/recargar", status_code=202)
def recargar_transacciones(pedido: PedidoRango, background: BackgroundTasks, authorization: str = Header(None)):
    try:
        hoy = datetime.now(ZoneInfo(config.ZONA_HORARIA)).date()
        if pedido.desde > pedido.hasta:
            raise HTTPException(422, "La fecha 'desde' no puede ser posterior a 'hasta'.")
        if pedido.hasta > hoy:
            raise HTTPException(422, "La fecha 'hasta' no puede ser posterior a hoy.")
        if pedido.hasta < transacciones.DESDE_MINIMO:
            raise HTTPException(422, "Solo se cargan presupuestos y OV desde el 01/01/2022.")
        if (pedido.hasta - pedido.desde).days + 1 > config.MAX_DIAS_CONSULTA:
            raise HTTPException(422, f"El rango no puede superar {config.MAX_DIAS_CONSULTA} dias: para la carga "
                                     "inicial, recargar de a un anio.")
        return _iniciar_transacciones(authorization, background, "periodo", pedido.desde, pedido.hasta)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Error al iniciar la recarga de transacciones")
        raise HTTPException(500, f"Error interno al iniciar la recarga de presupuestos y OV: {e}")
