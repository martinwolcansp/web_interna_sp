# datos-comunes-api

Servicio que carga en la base de la web interna las **transacciones de NetSuite que usan varios módulos**: la capa común de la Fase 2 de la reestructuración de la base (ver el plan de reestructuración y `supabase/BASE_DE_DATOS.md`).

Es el único servicio que debería traer de NetSuite estos datos. Los módulos (Clientes activos, Indicadores, Informe MKT, Comisiones) los leen de la base.

## Qué carga

| Entrega | Qué | Tablas |
|---|---|---|
| 2a (23/12/2026) | Artículos, precios, presupuestos y OV de productos por rango de fechas. Es `app/articulos.py`, movido sin cambios desde `informe-mkt-api`. | `ns_articulo`, `ns_articulo_precio`, `ns_transaccion`, `ns_transaccion_linea`, `ns_sincronizacion` |
| 2b (próxima) | OV y presupuestos desde 2022, de todas las unidades, con carga incremental y columnas comerciales. | Las mismas, con columnas nuevas |

## Endpoints

- `GET /health`: lo usa el healthcheck del Dockerfile.
- `POST /articulos/actualizar {desde, hasta}`: actualización manual (botón "Actualizar artículos" de `pages/informes-mkt/actualizable.html`). Permiso: editar en Informes de MKT. Responde enseguida; el avance queda en `ns_sincronizacion`.

Documentación interactiva en `/docs`.

## Desde la PC

```
python actualizar_articulos.py 2026-09-01 2026-09-30 --simular
python actualizar_articulos.py 2026-09-01 2026-09-30
```

`--simular` trae todo de NetSuite y muestra el resumen sin escribir nada. Sin `--simular` guarda en Supabase con el usuario técnico del `.env` (`DATOS_BOT_EMAIL` / `DATOS_BOT_PASSWORD`).

## Coolify

Una aplicación por ambiente, en la misma red de Docker que los otros servicios.

- Repositorio `web_interna_sp`. Rama: `develop` en desarrollo, `main` en producción.
- Build Pack: **Dockerfile**. Base Directory: **`/servicios/datos-comunes-api`**. Puerto: **8000**. Watch Paths: `servicios/datos-comunes-api/**`.
- Dominio: `https://datos-comunes-api.200.5.196.51.sslip.io` (desarrollo) / `https://datos-comunes-api.200.5.196.50.sslip.io` (producción). La URL de cada ambiente está en `js/config.js` (`datosComunesApiUrl`).
- Variables de entorno: las de `.env.example`. Las de NetSuite son las mismas que las de `informe-mkt-api`.

## Archivos

- `app/articulos.py`: catálogo, precios, presupuestos y OV con sus líneas.
- `app/netsuite.py`: token M2M y `suiteql()` (copia de `informe-mkt-api`).
- `app/supabase_rest.py`: lectura y escritura en Supabase con el token del usuario (copia de las funciones genéricas de `informe-mkt-api`).
