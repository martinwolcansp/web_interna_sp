# clientes-api

Servicio que actualiza el mosaico **Clientes activos** de la web interna. Dos informes, cada uno con su botón y su corrida (`cli_corrida`):

| Informe | Endpoint | Sección de permisos | Tablas |
|---|---|---|---|
| Segmentación Clientes | `POST /clientes/segmentacion/actualizar` | `clientes-segmentacion` | `cli_cliente`, `cli_establecimiento` |
| Análisis Bajas | `POST /clientes/bajas/actualizar?periodo=AAAA-MM` | `clientes-bajas` | `cli_baja` |

Las páginas (`pages/clientes-activos/segmentacion.html` y `bajas.html`) leen las tablas directo de Supabase; el servicio solo escribe.

## Modelo de datos (`supabase/migracion_42_clientes_activos.sql`)

- **`cli_cliente`**: un registro por cliente principal de NetSuite (sin parent, ej. `C00404`). Es la tabla maestra: lo que se sume más adelante va en tablas hijas `cli_<tema>` con FK a `cli_cliente.ns_id` (como `cli_establecimiento`), o en `datos` (jsonb) si es un atributo suelto.
- **`cli_establecimiento`**: subclientes (`C00404-1`), uno por cuenta ByKom, con estado de servicio y si cuenta como activo.
- **`v_cli_cliente`**: vista con totales de establecimientos activos/inactivos y el `contacto.id` de la integración NetSuite ↔ GHL (enlace por `ghl_contact_id`, sin FK dura).
- **Compras (desde el 28/12/2026):** ya no las carga este servicio. Las OV están en la capa común (`ns_transaccion`, la carga `datos-comunes-api`) y la web las lee con la vista **`v_cli_compra`**, con las mismas columnas y el mismo criterio que la tabla anterior: OV de productos (tipo 1) de Alarmas : Nuevas y Comodato, vigentes, desde 2022, asignadas al cliente principal (migraciones `20261224_1200_v_cli_compra.sql` y `20261228_1000_v_cli_cliente_capa_comun.sql`). La tabla `cli_compra` y `app/compras.py` se borraron en la Fase 4 (migración `20261228_1700_fase4_limpieza.sql`).
- **`cli_compra`** (`migracion_43_clientes_compras.sql`): compras de cada cliente, una fila por OV de productos (tipo de orden de venta 1) desde 2022, cargada en la actualización de Segmentación (`app/compras.py`). El comodato cuenta como compra, marcado. Unidad comercial: de la OV, si no del presupuesto, si no de la oportunidad (solo cargada desde 2026; las compras viejas tienen solo unidad de negocio). La vista `v_cli_cliente` suma cantidad, última compra y monto.
- **`cli_baja`**: foto de las bajas, una fila por establecimiento y fecha de suspensión.

Nada se borra: lo que deja de venir de NetSuite queda con `vigente = false`.

## Por qué las bajas se guardan como foto

La búsqueda "SP Clientes Suspendidos por Baja" filtra por el estado **actual** del establecimiento (suspensión por baja, deuda o solicitud). Diagnóstico del 30/10/2026:

- Una "SUSPENSION POR BAJA" pasa después a **BAJA** definitiva (2.573 establecimientos en ese estado) y la búsqueda guardada la pierde: septiembre tenía 117 bajas el 05/10 y 116 el 30/10. Por eso el servicio busca también el estado BAJA (`CRITERIO_BAJAS`).
- Las cuentas ByKom se reutilizan creando un **establecimiento nuevo**: 1.274 números de establecimiento tienen 2 o 3 registros en NetSuite (13.795 establecimientos, 12.416 números distintos). El registro del cliente que se dio de baja queda.
- El historial de cambios (notas del sistema) no se puede leer por SuiteQL con el rol de la integración.

Así, el informe por fecha de suspensión es casi estable, pero un establecimiento reactivado o con otra fecha de suspensión sale del mes. Por eso cada actualización de un mes suma a la foto (no pisa el estado de la primera captura) y las bajas que ya no figuran quedan `vigente = false` con su estado actual.

## Plan de acción (`app/plan_accion.py`)

Misma clasificación que el informe manual: por motivo de baja y, para "Otro", por el comentario ("fallec" → baja definitiva). Validado con septiembre 2026: mismas cantidades por categoría. La prioridad y la acción recomendada de cada categoría están en la página (`PLAN`).

## Puesta en marcha

1. **Supabase**: correr `supabase/migracion_42_clientes_activos.sql`. Después, en Permisos por Área, dar **ver** en *Clientes activos* (mosaico) y **ver/editar** en *Clientes activos - Segmentacion* y *- Analisis Bajas* a las áreas que correspondan.
2. **Diagnóstico desde la PC** (una vez, con el `.env` completo):
   ```
   python diagnostico_clientes.py
   ```
   Ya se corrió el 30/10/2026: los ids de los campos quedaron como valores por defecto en `app/config.py`. Con `--rapido` repite solo los conteos (estados, cuentas reutilizadas, bajas de septiembre por estado).
3. **Prueba sin Supabase**:
   ```
   python probar.py segmentacion
   python probar.py bajas 2026-09
   ```
   Bajas de septiembre debería dar 116 (lo que trae hoy la búsqueda guardada).
4. **Coolify**: otra aplicación del mismo repo, igual que indicadores-api. Build Pack Dockerfile, Base Directory `/servicios/clientes-api`, puerto 8000, health check `/health`, Watch Paths `servicios/clientes-api/**`. Variables: las del `.env.example`, con `SUPABASE_URL` interna y `NETSUITE_PRIVATE_KEY` cargada sola con **+ Add** (ver README de indicadores-api).
5. Poner el dominio en `API_BASE_URL` de `pages/clientes-activos/segmentacion.html` y `bajas.html` (hoy `https://clientes-api.200.5.196.50.sslip.io`).

## Clientes activos + contactos (`app/contactos/`, migraciones 55 y 56)

Pestaña `pages/clientes-activos/contactos.html`, sección de permisos `clientes-contactos`. Primera etapa de la sincronización de contactos ByKom → NetSuite → GHL: no escribe en NetSuite ni en GHL.

**Carga de exports de ByKom** — `POST /clientes/contactos/cargar` (multipart, campo `archivo`, permiso editar):

1. Reconoce el archivo por sus columnas: *Clientes cuenta* (.XLS, BIFF, se lee con `xlrd`) o *Clientes contactos* (.xlsx, `openpyxl`).
2. Guarda el archivo como respaldo en Storage: `bykom-exports/<cuentas|contactos>/<AAAA-MM-DD_HHMMSS>_<archivo>`. Se conservan los últimos `CARGAS_A_CONSERVAR` (20).
3. Crea la fila en `cnt_carga` y procesa en segundo plano (`app/contactos/carga.py`); la página sigue el avance leyendo `cnt_carga`.
4. Upsert en `cnt_bykom_cuenta` / `cnt_bykom_contacto` por `order_id`. Lo que no vino queda `vigente = false` con `no_vigente_desde`. Los cambios respecto de la carga anterior (altas, bajas, deshabilitadas, teléfonos cambiados) van a `cnt_evento`; la primera carga de cada tipo no genera eventos.

Reglas de ByKom (`app/contactos/telefonos.py`):

- La cuenta de un contacto es el último token de `nombre_dos` (`ANDREA 7005` → `7005`). Con las cuentas cargadas, sólo se acepta si es una cuenta real: **subir primero Clientes cuenta**.
- Teléfono genérico: el mismo número en `GENERICO_MIN_CUENTAS` (10) cuentas o más (policía, bomberos, UDEC). No se usa para proponer teléfonos.
- Cada número se separa en característica y número, sin 54, 9, 0 ni 15 (igual que `split_phone()` de la integración GHL). Celular o fijo se infiere: con 15 adelante es celular; si no, los que empiezan con 4 o 2 son fijos.

Variables nuevas (opcionales): `BUCKET_BYKOM`, `CARGAS_A_CONSERVAR`, `GENERICO_MIN_CUENTAS`, `MAX_MB_ARCHIVO`, `MINUTOS_CARGA_COLGADA`.

**Comparación** — corrida `contactos` de `cli_corrida` (`app/informes/contactos.py` + `app/contactos/cruce.py`). Se dispara sola al terminar cada carga (si ya hay cuentas y contactos) y con el botón *Recalcular comparación* (`POST /clientes/contactos/actualizar`). Arma `cnt_propuesta`, una fila por registro de NetSuite y campo:

| Campo | NetSuite |
|---|---|
| `celular` | `altphone` + `custentity_ap_codigo_area_tel_celular` |
| `fijo` | `phone` + `custentity_ap_codigo_de_area_telefono` |
| `telefono2` | `custentity_ap_telefono_contacto2` + `custentity_ap_codigo_area_tel_cont2` |

- Establecimiento: teléfonos de su propia cuenta. Cliente principal: los de su mejor cuenta (habilitada y con establecimiento activo primero). Dentro de la cuenta, primero el titular (comparte una palabra del nombre con la cuenta).
- Acción: `completar` (NetSuite vacío; va al CSV por defecto), `igual` (el número ya está en algún campo del registro), `distinto` (se revisa y se marca a mano), `sin_dato`, `ya_no_en_bykom`.
- Las marcas manuales se conservan entre cálculos mientras el número propuesto no cambie.
