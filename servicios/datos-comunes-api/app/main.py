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

import logging
from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import articulos, config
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
