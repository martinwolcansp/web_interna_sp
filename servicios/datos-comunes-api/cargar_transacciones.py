# cargar_transacciones.py — Carga de presupuestos y OV de productos a la capa
# comun (ns_transaccion, ns_transaccion_linea) desde la terminal: la PC o la
# terminal del contenedor de datos-comunes-api en Coolify. Misma logica que
# los endpoints /transacciones/* (app/transacciones.py).
#
#   python cargar_transacciones.py --inicial
#       Carga inicial: recarga de a un anio, del 2022 a hoy (una fila de
#       ns_sincronizacion por anio). Si un anio falla, se corta: se puede
#       volver a correr, porque recargar un anio no duplica nada.
#   python cargar_transacciones.py 2024-01-01 2024-12-31
#       Recarga un periodo (como el boton "Recargar periodo").
#   python cargar_transacciones.py --incremental
#       Lo modificado desde la ultima carga correcta (como la corrida de las 16 hs).
#   --simular   trae de NetSuite y muestra el resumen, sin escribir nada.
#
# Guarda con el usuario tecnico del entorno (DATOS_BOT_EMAIL / DATOS_BOT_PASSWORD),
# que necesita permiso editar en Datos comunes. No correr cerca de las 16 hs
# (el limite de consultas simultaneas de NetSuite se comparte).

import sys
from collections import Counter
from datetime import date, datetime
from zoneinfo import ZoneInfo

from app import config, transacciones
from app import supabase_rest as sb

args = [a for a in sys.argv[1:] if not a.startswith("--")]
simular = "--simular" in sys.argv
inicial = "--inicial" in sys.argv
incremental = "--incremental" in sys.argv
hoy = datetime.now(ZoneInfo(config.ZONA_HORARIA)).date()

if inicial and not args:
    periodos = [(max(date(a, 1, 1), transacciones.DESDE_MINIMO), min(date(a, 12, 31), hoy))
                for a in range(transacciones.DESDE_MINIMO.year, hoy.year + 1)]
elif incremental and not args:
    periodos = None
elif len(args) == 2 and not (inicial or incremental):
    periodos = [(date.fromisoformat(args[0]), date.fromisoformat(args[1]))]
else:
    sys.exit("Uso: python cargar_transacciones.py (--inicial | --incremental | AAAA-MM-DD AAAA-MM-DD) [--simular]")


def resumen(r):
    trans = r.get("transacciones", [])
    print("\nTransacciones por tipo y origen de la unidad comercial:")
    for k, n in Counter((f["tipo"], f["unidad_comercial_origen"] or "sin dato") for f in trans).most_common():
        print(f"  {n:6d}  {k[0]:9s} {k[1]}")
    print("\nUnidad comercial (las 15 mas frecuentes):")
    for k, n in Counter(f["unidad_comercial"] or "sin dato" for f in trans).most_common(15):
        print(f"  {n:6d}  {k}")
    print("\nDetalle:", r["detalle"])


def token_bot():
    if not (config.DATOS_BOT_EMAIL and config.DATOS_BOT_PASSWORD):
        sys.exit("Falta DATOS_BOT_EMAIL / DATOS_BOT_PASSWORD en el entorno.")
    return sb.iniciar_sesion(config.DATOS_BOT_EMAIL, config.DATOS_BOT_PASSWORD)


def correr(modo, desde=None, hasta=None):
    if simular:
        if modo == "incremental":
            sys.exit("--simular con --incremental necesita leer la ultima carga: usar un periodo corto.")
        resumen(transacciones.ejecutar(None, modo, desde, hasta, simular=True))
        return
    # Un login por periodo: el token del usuario tecnico vence a la hora.
    token = token_bot()
    marca = None
    if modo == "incremental":
        ultima = transacciones.ultima_correcta(token)
        if ultima is None:
            sys.exit("No hay ninguna carga terminada: correr primero --inicial.")
        marca = ultima.astimezone(ZoneInfo(config.ZONA_HORARIA)).replace(tzinfo=None) - transacciones.MARGEN_INCREMENTAL
        desde, hasta = marca.date(), hoy
    sinc = transacciones.crear_sincronizacion(token, modo, desde, hasta, config.DATOS_BOT_EMAIL)
    if not sinc:
        sys.exit("Ya hay una carga de presupuestos y OV en curso.")
    r = transacciones.ejecutar(token, modo, desde, hasta, sinc_id=sinc["id"], marca=marca, renovar_token=token_bot)
    print("Detalle:", r["detalle"])


if periodos is None:
    correr("incremental")
else:
    for d, h in periodos:
        print(f"\n===== Periodo {d:%d/%m/%Y} a {h:%d/%m/%Y}")
        correr("periodo", d, h)
