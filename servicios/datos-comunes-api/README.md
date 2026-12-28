# datos-comunes-api

Servicio que carga en la base de la web interna las **transacciones de NetSuite que usan varios módulos**: la capa común de la Fase 2 de la reestructuración de la base (ver el plan de reestructuración y `supabase/BASE_DE_DATOS.md`).

Es el único servicio que debería traer de NetSuite estos datos. Los módulos (Clientes activos, Indicadores, Informe MKT, Comisiones) los leen de la base.

## Qué carga

| Entrega | Qué | Tablas |
|---|---|---|
| 2a (23/12/2026) | Artículos, precios, presupuestos y OV de productos por rango de fechas. Es `app/articulos.py`, movido sin cambios desde `informe-mkt-api`. | `ns_articulo`, `ns_articulo_precio`, `ns_transaccion`, `ns_transaccion_linea`, `ns_sincronizacion` |
| 2b (23/12/2026) | Presupuestos y OV de productos desde 2022, con carga incremental y columnas comerciales (unidad de negocio, unidad comercial con su origen, categoría, título). Es `app/transacciones.py`. Migración `20261223_1600_datos_comunes_base.sql`. | `ns_transaccion`, `ns_transaccion_linea`, `ns_sincronizacion` (tipo `transacciones`) |

## Endpoints

- `GET /health`: lo usa el healthcheck del Dockerfile.
- `POST /articulos/actualizar {desde, hasta}`: actualización manual (botón "Actualizar artículos" de `pages/informes-mkt/actualizable.html`). Permiso: editar en Informes de MKT. Responde enseguida; el avance queda en `ns_sincronizacion`.
- `POST /transacciones/actualizar`: presupuestos y OV modificados en NetSuite desde la última carga correcta, menos 1 día de margen. La pide la corrida de las 16 hs de `informe-mkt-api` y el botón "Traer cambios". No borra nada.
- `POST /transacciones/recargar {desde, hasta}`: todo lo que tiene fecha en el rango (hasta 400 días, desde el 01/01/2022), en tramos de 3 meses, y borra lo guardado en el rango que ya no está en NetSuite. Botón "Recargar período" y carga inicial.
- Las dos piden permiso editar en Datos comunes (`datos-comunes`) y responden enseguida con el id de `ns_sincronizacion`. Una sola carga de transacciones a la vez.
- La carga sigue en segundo plano con el usuario técnico (`DATOS_BOT_EMAIL` / `DATOS_BOT_PASSWORD`), con una sesión nueva por tramo, porque el token de quien aprieta el botón vence a la hora de emitido. Sin usuario técnico configurado usa el token del usuario. Una carga que sigue "en curso" después de 20 minutos se cierra sola al iniciar la siguiente.

### Regla de unidad comercial y categoría

La de la transacción; si no tiene, la del presupuesto de origen (solo OV); si no, la de la oportunidad del presupuesto o, si no tiene, la de la OV. `unidad_comercial_origen` dice de dónde salió (`ov`, `presupuesto` u `oportunidad`). Es la regla de `indicadores-api` (`app/fuentes/ov.py`). Clientes activos usa solo las de origen `ov`.

Documentación interactiva en `/docs`.

## Desde la PC

```
python actualizar_articulos.py 2026-09-01 2026-09-30 --simular
python actualizar_articulos.py 2026-09-01 2026-09-30
```

`--simular` trae todo de NetSuite y muestra el resumen sin escribir nada. Sin `--simular` guarda en Supabase con el usuario técnico del `.env` (`DATOS_BOT_EMAIL` / `DATOS_BOT_PASSWORD`).

Presupuestos y OV (también desde la terminal del contenedor en Coolify):

```
python cargar_transacciones.py --inicial
python cargar_transacciones.py 2024-01-01 2024-12-31 [--simular]
python cargar_transacciones.py --incremental
```

`--inicial` recarga de a un año, de 2022 a hoy. Si un año falla, se puede volver a correr: recargar no duplica nada. No correr cerca de las 16 hs.

## Coolify

Una aplicación por ambiente, en la misma red de Docker que los otros servicios.

- Repositorio `web_interna_sp`. Rama: `develop` en desarrollo, `main` en producción.
- Build Pack: **Dockerfile**. Base Directory: **`/servicios/datos-comunes-api`**. Puerto: **8000**. Watch Paths: `servicios/datos-comunes-api/**`.
- Dominio: `https://datos-comunes-api.200.5.196.51.sslip.io` (desarrollo) / `https://datos-comunes-api.200.5.196.50.sslip.io` (producción). La URL de cada ambiente está en `js/config.js` (`datosComunesApiUrl`).
- Variables de entorno: las de `.env.example`. Las de NetSuite son las mismas que las de `informe-mkt-api`.

## Archivos

- `app/articulos.py`: catálogo, precios, presupuestos y OV con sus líneas.
- `app/transacciones.py`: presupuestos y OV de la capa común (incremental y por período). Usa las funciones de líneas de `articulos.py`.
- `cargar_transacciones.py`: la misma carga desde la terminal.
- `app/netsuite.py`: token M2M y `suiteql()` (copia de `informe-mkt-api`).
- `app/supabase_rest.py`: lectura y escritura en Supabase con el token del usuario (copia de las funciones genéricas de `informe-mkt-api`).
