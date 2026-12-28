# informe-mkt-api

Servicio que actualiza el **Informe MKT** desde la web interna: botón **Actualizar** con rango **Desde / Hasta**.
Reemplaza los pasos manuales de `Actualizacion_Informe_MKT.docx` y trae NetSuite por API en vez del Excel.

## Qué hace una corrida

1. Descarga de GHL los contactos (por fecha de alta) y las oportunidades (por "Actualizado el") del rango.
2. Trae de NetSuite las oportunidades por **SuiteQL** (API REST), replicando la búsqueda guardada 2933 "SP- Fede Oportunidades por Vendedor (Detalle)" con las mismas columnas que el Excel. Validado el 01/10/2026 contra el Excel del 21/09 (`comparar_netsuite_excel.py`).
3. Hace upsert de `contacto` y `oportunidad` en Supabase, con el mismo mapeo que `generar_sql.py`.
4. Calcula el Resumen ejecutivo con la misma lógica que `actualizar_resumen_ejecutivo.py`: NetSuite manda y GHL completa lo que falta.
5. Guarda el resultado en `informe_mkt_corrida`. La página `pages/informes-mkt/actualizable.html` muestra la última corrida OK y la fecha hasta la que están actualizados los datos.

Los días se cortan en hora de Argentina; los scripts manuales cortaban en UTC.

### Visitas y presupuestos (08/10/2026)

Después de las oportunidades, la corrida trae las **citas de los calendarios de GHL** del rango (`ghl.traer_citas`, todas las de cada calendario) y los **presupuestos de NetSuite** (`netsuite.traer_presupuestos`, transacciones Estimate: los de fecha en el rango y los posteriores de los clientes visitados). `app/visitas.py` arma el bloque del *Informe por vendedor*: visita concretada = cita con fecha ya pasada y estado distinto de *Cancelada*, *No asistió* e *Inválida* (`visitas.es_concretada`; en septiembre ninguna cita estaba marcada *Asistió*), vendedor = usuario asignado a la cita (`VENDEDOR_GHL_IDS`), y cada visita se asocia con los presupuestos del mismo cliente (ID CLIENTE CRM) con fecha igual o posterior a la visita y anterior a la siguiente visita de ese cliente. El bloque viaja dentro del panel como `<script id="visitas-data">`. Si GHL o NetSuite fallan en este paso, el informe se arma igual y queda el aviso.

**Desde la Fase 2 (entrega 2e, 28/12/2026)** los presupuestos ya no se traen de NetSuite ni se guardan en `informe_mkt_ns_presupuesto`: salen de la capa común con la vista `v_mkt_presupuesto` (`acumulado.leer_presupuestos`, mismos campos que antes). La actualización completa le pide primero a `datos-comunes-api` que traiga lo modificado (`app/capa_comun.py`); si no puede, usa lo que la capa ya tiene y deja una advertencia. Migraciones `20261228_1500_mkt_presupuesto_capa_comun.sql` y `20261228_1600_cli_sin_compra_capa_comun.sql` (esta última pasa `fn_cli_sin_compra` a la capa común).

Requisitos: migración `migracion_22_informe_mkt_visitas_presupuestos.sql` y que el token de GHL tenga permiso de calendarios (`calendars.readonly`, `calendars/events.readonly`). Prueba sin escribir nada: `python diagnostico_visitas.py 2026-09-01 2026-09-30`.

### Comisiones por vendedor (13/10/2026; configuración y liquidaciones 14/10/2026; fondo comisionable y reparto 19/10/2026)

Botón **Comisiones por vendedor** en el *Informe por vendedor*: pop up con las OV de abonos de las oportunidades ganadas del período, la base comisionable y la comisión. Lo arma `POST /informe-mkt/comisiones {desde, hasta}` (`app/comisiones.py`), que consulta NetSuite en vivo (permiso **ver** en Informes de MKT o en Comisiones).

- **Oportunidades ganadas**: las mismas del informe (búsqueda 2933, estados 12 / 13). Vendedor = representante de la oportunidad.
- **OV de abonos**: `SalesOrd` cuya oportunidad es una ganada, o cuyo presupuesto de origen (`custbody_3k_trans_orig_ov`) es de una ganada; solo tipo *ABONOS (Contrato)* (incluye *PRODUCTOS y ABONOS (Contrato)*). **Una OV por oportunidad**: la primera por fecha que no esté *Cerrada*; las OV mensuales siguientes del contrato viajan como `ov_mensuales` y no suman.
- **Abonos**: líneas cuyo artículo empieza con `ABO` (nombre por `BUILTIN.DF(tl.item)`: el rol no puede leer la tabla `item`). Código = `codigo_abono()`: `ABO-10`, `ABO-403-AC`…
- **Configuración** (migraciones 28 a 31, *Panel de administración → Comisiones*): `comision_abono` (cada abono con su `unidad_id`; sin unidad = no incluido), `comision_unidad` (unidad de comisión con **Incluido desde** = N y **Comisiona**; con `false` sus abonos no suman: van a *Otros ABO*) y `comision_vendedor` (id = ID interno del empleado representante de ventas en NetSuite; se carga con `POST /comisiones/vendedores/sincronizar`, que trae los representantes de las oportunidades de los últimos 12 meses, y al liquidar) y `comision_porcentaje` (porcentaje del fondo comisionable de cada `vendedor_id` en cada unidad). El vendedor de cada oportunidad se toma por `transaction.employee`. Las liquidaciones guardan `vendedor_id` y la vista `comision_liquidacion_por_vendedor` permite sacar totales por vendedor entre meses. Un abono que no está en la tabla se avisa y no suma.
- **Cálculo: fondo comisionable por unidad y reparto** (`aplicar_fondos`, 19/10/2026): por unidad y mes, con las ventas de **todos** los vendedores, **ventas** = OV con al menos un abono de la unidad; **comisionan** = ventas − N + 1 (mínimo 0); **fondo comisionable** = base × comisionan / ventas (promedio por venta × ventas que comisionan; cada línea aporta importe × factor). El fondo comisionable se reparte por el porcentaje de cada vendedor, sin importar quién vendió. Las ventas *Sin asignar* suman al fondo y no reciben. Si los porcentajes no suman 100 % lo que falta queda sin repartir (aviso). La respuesta trae `fondos`, `reparto`, `vendedores` y `totales`.
- **Liquidaciones**: `POST /comisiones/liquidar {mes: "AAAA-MM"}` (permiso **editar** en Comisiones) calcula el mes completo y lo guarda con `fn_comision_guardar_liquidacion` en `comision_liquidacion` (+ `_vendedor`, `_linea`), junto con la configuración usada (abonos, unidades y porcentajes) y `modelo = 'fondo'`. Una por mes: si ya existe responde 409; para regenerar se elimina desde la página.

Migración 32: limpieza (borra `comision_abono.incluido` / `incluido_desde` y su trigger, `por_abono` y las columnas de línea del cálculo por vendedor). Se detiene si queda alguna liquidación del modelo anterior.

Migración 33: `comision_liquidacion.oportunidades`, todas las ganadas del mes con su situación (suman al fondo / con OV que no suma / sin OV de abonos), que la liquidación muestra con totales y listado (y en el Excel).

Por qué una oportunidad entra o no: `python diagnostico_oportunidad.py OPT_SP19146` (revisa fecha, estado, representante, presupuestos, OV y su tipo, y líneas ABO).

Prueba desde la PC, sin la web (lee la configuración con el usuario técnico): `python diagnostico_comisiones.py 2026-09-01 2026-09-30`.

## Puesta en marcha

### 1. Supabase

Correr `web_interna_sp/supabase/migracion_17_informe_mkt_corridas.sql` en el SQL Editor de Supabase Studio.

Quien apriete el botón necesita permiso **editar** en *Informes de MKT*. Para que también se actualicen las tablas `contacto` y `oportunidad`, necesita además permiso **editar** en *Integración NetSuite-GHL*. Sin este segundo permiso, el informe se calcula igual y la corrida termina con un aviso.

### 2. NetSuite (hecho el 01/10/2026)

- **Integración** "SP Servicios internos M2M": Client Credentials (M2M), scopes RESTlets y Servicios web REST. Es la integración única para los servicios de servidor; cada servicio usa su propio certificado.
- **Certificado** en `certificados/` (vence 30/09/2028), asociado en "Configuración de credenciales de cliente OAuth 2.0" a Martin Wolcan con el rol **SP WEB SERVICE INTEGRATION**.
- **Permisos que necesita el rol** además de los que ya tenía: *SuiteAnalytics Workbook* (Informes), *Buscar transacción* (Transacciones) y *Clases* (Listas), todos en Ver.
- **No se usa RESTlet**: los RESTlets de la cuenta rechazan el token M2M (`INVALID_LOGIN_ATTEMPT`, probado también con el de Power BI), mientras que la API REST lo acepta. El script `netsuite/RL_SP_Informe_MKT_Oportunidades.js` (2569) queda sin uso y se puede desactivar.
- Si cambia la búsqueda guardada (vendedores, subsidiaria, columnas), actualizar `VENDEDORES`, `SUBSIDIARIA` o la consulta en `app/netsuite.py`.

Pruebas desde la PC: `python probar_conexiones.py --desde AAAA-MM-DD --hasta AAAA-MM-DD` y `python comparar_netsuite_excel.py`.

### 3. Coolify

El servicio vive en el mismo repo que la web (`web_interna_sp/servicios/informe-mkt-api`), pero corre como **otra aplicación** de Coolify, porque la web es estática (`serve .`) y este servicio es Python.

1. New Resource → mismo repo `web_interna_sp`, rama `main`.
2. Build Pack: **Dockerfile**. Base Directory: **`/servicios/informe-mkt-api`**. Puerto: **8000**. Health check: `/health`.
3. Variables de entorno: las del `.env` (que no está en el repo), sin `NETSUITE_PRIVATE_KEY_PATH`. En `NETSUITE_PRIVATE_KEY` pegar la salida de `python clave_una_linea.py`.
4. Anotar el dominio y ponerlo en `API_BASE_URL` de `pages/informes-mkt/actualizable.html`. Hoy dice `https://informe-mkt-api.200.5.196.50.sslip.io`.
5. Si Coolify redespliega esta aplicación con cada push del repo, se puede limitar a cambios en `servicios/informe-mkt-api/**` (Watch Paths), para que los cambios de la web no la reinicien.

La web no expone el código del servicio: `serve.json` en la raíz redirige `/servicios/**` al inicio, y `.env` y `certificados/` están en `.gitignore`.

### 4. Web interna

`js/versiones/informes-mkt.js` ya tiene la entrada **Actualizable** primera en el selector. Hacer commit y push de `web_interna_sp`. Los informes mensuales estáticos (`2026-09.html`) quedan como estaban.

## Actualización automática (lunes a viernes, 16 hs)

`app/corrida_programada.py` hace lo mismo que el botón, con el rango calculado en hora de Argentina:

- Siempre corre del 1 del mes en curso a hoy.
- Desde el 03/12/2026 es una **actualización rápida** (como el botón sin la casilla *Incluir visitas, presupuestos y Auditoría*): no trae visitas, presupuestos ni clientes de NetSuite para la Auditoría. Esos datos se cargan con una manual con la casilla tildada o con `--completa`. Se cambió porque los días con dos rangos superaba el Timeout de la tarea en Coolify (300 s por defecto).
- En los primeros 3 días hábiles del mes (`DIAS_HABILES_MES_ANTERIOR`), antes corre el mes anterior completo para tomar los cierres tardíos. Lo corre primero para que la página muestre el mes en curso.
- Si hay una actualización manual en curso, espera hasta 20 minutos (`MINUTOS_ESPERA_EN_CURSO`).
- En el historial figura como **Automática** (columna `origen`, migración 20).
- Sale con código 1 si algo falla, así Coolify marca la ejecución como fallida.

Como no hay un usuario de la web, inicia sesión con un **usuario técnico** de Supabase (`INFORME_BOT_EMAIL` / `INFORME_BOT_PASSWORD`). Ese usuario necesita permiso **editar** en *Informes de MKT* y en *Integración NetSuite-GHL*.

**Capa común (desde la Fase 2, 23/12/2026):** antes de los rangos, la corrida le pide a `datos-comunes-api` que traiga los presupuestos y OV modificados en NetSuite (`POST /transacciones/actualizar`, `app/capa_comun.py`) y espera hasta `MINUTOS_ESPERA_CAPA_COMUN` (5) a que termine. Usa `DATOS_COMUNES_API_URL`, la dirección **interna** de `datos-comunes-api` en la red de Docker (la pública no funciona desde la VM). Si falla, el informe se actualiza igual y la tarea termina con error. El usuario técnico necesita además permiso editar en *Datos comunes*. `--sin-capa-comun` lo saltea.

**Tarea en Coolify:** aplicación `informe-mkt-api` → **Scheduled Tasks** → **Add**.

- Command: `python -m app.corrida_programada`
- Frequency: `0 16 * * 1-5` si la zona horaria del servidor en Coolify es `America/Argentina/Buenos_Aires`, o `0 19 * * 1-5` si es UTC.

Pruebas:

```
python -m app.corrida_programada --simular
python -m app.corrida_programada --desde 2026-10-01 --hasta 2026-10-06
```

`--simular` muestra los rangos que correría sin ejecutar nada. `--forzar` corre aunque sea sábado o domingo. `--completa` incluye visitas, presupuestos y Auditoría (conviene subir el Timeout de la tarea si se usa).

## Prueba rápida sin la web

```
curl -X POST "https://<dominio-coolify>/informe-mkt/actualizar" -H "Authorization: Bearer <access token de Supabase>" -H "Content-Type: application/json" -d "{\"desde\":\"2026-10-01\",\"hasta\":\"2026-10-01\"}"
```

El avance queda en la tabla `informe_mkt_corrida`, en las columnas `estado`, `paso`, `mensaje` y `log`.

## Artículos, precios, presupuestos y OV de productos

Desde el 23/12/2026 esta actualización está en **`datos-comunes-api`** (Fase 2 de la reestructuración de la base, entrega 2a): mismo código (`app/articulos.py`), mismo endpoint (`POST /articulos/actualizar`) y mismas tablas (`ns_*`), en otro servicio. Ver `servicios/datos-comunes-api/README.md`. `diagnostico_articulos.py` quedó acá porque usa las oportunidades y las comisiones del Informe MKT.

