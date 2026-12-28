# indicadores-api

Servicio que actualiza **Indicadores por Área** de la web interna. Un módulo por área en `app/areas/` (Posventa, Instalaciones, Ampliaciones, Comunicaciones y Servicio Técnico): **Posventa** (reemplaza el Power BI "Análisis Posventa V3") e **Instalaciones** (reemplaza "Análisis Instalaciones V2"). Los dos reemplazan el RESTlet `powerbi-netsuite-api`.

## Tablas comunes

Los datos que usan varias áreas se traen con `app/fuentes/` y se guardan en tablas comunes. Qué área usa cada tabla queda en `ind_tabla_area`, y de ahí salen los permisos (RLS): ve la tabla quien puede ver alguna de esas áreas.

| Tabla | Fuente | Búsqueda que replica | Áreas |
|---|---|---|---|
| `ind_caso_instalacion` | `fuentes/casos.py` | 2560, asignado 133 | posventa, instalaciones |
| `ind_caso_ov` | `fuentes/ov.py` | 2439 (facturación): desde el 28/12/2026, solo la relación caso–OV y su alcance | instalaciones, ampliaciones, comunicaciones |
| `ind_caso_ov_linea` | (sin uso desde el 28/12/2026; se borra en la Fase 4) | 2833 (artículos por caso) | — |

**Capa común (Fase 2, entrega 2d):** los datos de cada OV (número, fecha, estado, monto, comodato, unidad comercial, presupuesto y oportunidad) y sus líneas con la clasificación de artículos salen de `ns_transaccion`, `ns_transaccion_linea` y `ns_articulo`, que carga `datos-comunes-api`. Las páginas los leen con las vistas **`v_ind_caso_ov`** y **`v_ind_caso_ov_linea`** (migración `20261228_1100_indicadores_capa_comun.sql`), que tienen las mismas columnas que las tablas anteriores y el mismo permiso. Una OV nueva aparece en las vistas cuando la carga la capa común (corrida de las 16 hs o "Traer cambios").

Cada área actualiza con su propio botón y solo reescribe lo de su alcance. Posventa e Instalaciones traen los mismos casos, así que actualizar cualquiera de las dos refresca `ind_caso_instalacion` para ambas.

## Clasificación de los casos (`app/fuentes/clasificacion.py`)

Cada caso lleva dos dimensiones independientes:

- **Tipo de trabajo**: el tipo de proyecto sin "Alarma " (Instalación, Reprogramación, Traslado…). En los tipos viejos Alarma Hogar / Alarma Comercio, que en realidad eran unidad comercial, se deduce del título del presupuesto (reprogramación, traslado, ampliación, cámaras; si no, Instalación).
- **Clasificación comercial**: Unidad comercial › Categoría (`custbody_mw_sp_unidad_comercial`, `custbody_3k_categoria`). Se toma del presupuesto de origen de la OV de productos del caso; si no tiene, de la oportunidad; y si tampoco, de la equivalencia del tipo de proyecto viejo (Alarma Hogar → Hogar, Alarma Comercio → Comercio, Alarma Obra → Obra), sin categoría.

Las equivalencias están en la tabla `ind_equivalencia_tipo_proyecto` (editable; si está vacía se usan las del código). Cada caso guarda el origen del dato (`tipo_trabajo_origen`, `clasificacion_origen`). Requiere la `migracion_35_clasificacion_casos_instalacion.sql`, que hay que correr **antes** de desplegar el servicio.

## Consultas a NetSuite en paralelo

Las consultas por lotes de ids (clasificación, OV, líneas, clientes de las encuestas) y las páginas de una misma consulta se hacen en paralelo con `netsuite.suiteql_varias` / `suiteql_unidas`. Un semáforo común limita las llamadas simultáneas a `NETSUITE_CONCURRENCIA` (por defecto 3), aunque corran varias áreas a la vez. Si NetSuite rechaza por límite de concurrencia (429, `CONCURRENCY_LIMIT_EXCEEDED`) o falla la conexión, reintenta hasta 5 veces con espera creciente. La cuenta comparte ese límite con otras integraciones: no subirlo mucho.

## Qué hace una corrida de Instalaciones

1. Casos de instalación (la misma consulta que Posventa).
2. OV de productos de cada caso: el campo "OV de productos" del caso más las OV con alguna línea cuya "Orden de instalación" es el caso. Solo OV con tipo de orden de venta 1. Se consulta por listas de ids, lo que tarda unos segundos; con un único JOIN tardaba más de un minuto.
   De cada OV se guarda también si es comodato (`custbody_3k_comodato`), el presupuesto de origen (`custbody_3k_trans_orig_ov`) y la unidad comercial (`custbody_mw_sp_unidad_comercial`). La unidad comercial se toma de la OV; si no la tiene, del presupuesto; y si tampoco, de la oportunidad. El presupuesto y la oportunidad se consultan aparte, por ids, porque unidos a la consulta de OV la hacían 10 veces más lenta. Requiere la `migracion_27_indicadores_ov_comodato_unidad.sql`.
3. Líneas de esas OV, con categoría y subcategoría según las reglas de `PatronesCategorias` del Power BI, más dos patrones agregados: "Control remoto" y "Tarjeta memoria". `es_elemento` excluye IVA, descuentos, subtotales, mano de obra, cable (se vende por metro) y las categorías Servicios, Administrativo e Interno.
4. Los indicadores se calculan en `pages/indicadores-area/instalaciones.html`.

Validado el 13/10/2026: 520 de 528 pares caso-OV iguales a la búsqueda 2833.

Prueba sin tocar Supabase: `python probar_instalaciones.py`.

## Qué hace una corrida de Servicio Técnico

1. Busca el asignado "Servicio Técnico" entre los asignados de los casos (sin distinguir mayúsculas ni acentos; hoy es el 207). Si no lo encuentra o hay más de uno parecido, la corrida falla y lista los candidatos: cargar el id en `SERVICIO_TECNICO_ASIGNADO_A` (acepta varios separados por coma).
2. Trae los casos de ese asignado creados desde `SERVICIO_TECNICO_DESDE` (por defecto 2025-01-01; unos 16.300 casos a octubre de 2026), con cliente, técnico (sin los prefijos "DST " y "DAI "), estado, fecha de cierre, el **Problema ST** (`custevent_3k_problema_st`, tal como viene de NetSuite; filtro y gráfico propios en la página) y el comentario técnico (`custevent_3k_comentarios_tecnico`).
3. Clasifica cada caso en una **categoría de problema** (`app/fuentes/clasificacion_st.py`). El comentario técnico es texto libre con el trabajo realizado (14.851 textos distintos en 16.300 casos), así que no se puede agrupar por texto:
   - Si está configurado `SERVICIO_TECNICO_CAMPO_CATEGORIA` (campo del formulario estructurado), se usa ese valor.
   - Si no, palabras clave del comentario; si no alcanza, del título del caso. Validado el 30/10/2026: 99,3% de los casos clasificados.
   - Marca la **vuelta planificada** (el técnico dejó pendiente volver: "recoordinar 2T para…", "llevar…"), sin contar lo condicional ("si vuelve a fallar…").
   - Guarda el origen de la categoría (`categoria_origen`: formulario, comentario o título).
4. Upsert en su tabla propia `ind_servicio_tecnico_caso` (no usa las tablas comunes) y borra lo que ya no vino.
5. La página `pages/indicadores-area/servicio-tecnico.html` calcula la recurrencia por cliente (ventana de 30 a 365 días), la reincidencia y el retorno por categoría y por técnico, y el ranking de categorías. Por defecto no cuenta en la recurrencia las visitas no realizadas ni las bajas, y no toma las vueltas planificadas como reincidencia (las dos cosas se pueden cambiar con casillas).

Las categorías del formulario estructurado deberían ser las mismas que las de `clasificacion_st.py` (`ORDEN`), para que el histórico y los casos nuevos se puedan comparar.

Requiere la `migracion_44_indicadores_servicio_tecnico.sql` (sección `indicadores-servicio-tecnico`, tabla y RLS). Prueba sin tocar Supabase: `python probar_servicio_tecnico.py` (consulta NetSuite) o `python probar_servicio_tecnico.py --local` (reclasifica la última salida, para ajustar las reglas sin consultar NetSuite).

## Qué hace una corrida de Posventa

1. Trae de NetSuite por **SuiteQL** los casos de instalación (replica la búsqueda **2560**, filtrada por el asignado **133**) y los relevamientos posventa (búsqueda **2557**). Validado el 07/10/2026 contra las búsquedas: 459 casos y 356 relevamientos, con las mismas fechas, tipo de proyecto y tipo de posventa.
2. Trae de GHL los contactos con etiqueta `enviar_encuesta` / `enviar_encuesta_finalizada` y las respuestas del objeto personalizado de encuestas.
3. Hace upsert en `ind_caso_instalacion` (tabla común), `ind_posventa_relevamiento` e `ind_posventa_encuesta` y borra lo que ya no vino. Si GHL falla, se conservan las encuestas anteriores y la corrida termina con aviso.
4. Registra la corrida en `ind_corrida`. La página `pages/indicadores-area/posventa.html` lee las tablas directo de Supabase.

Trae todo desde las fechas de corte de las búsquedas (`CASOS_INSTALACION_DESDE` (acepta el nombre viejo `POSVENTA_CASOS_DESDE`), `POSVENTA_RELEV_DESDE`). Son pocos cientos de registros, así que no hace falta rango.

Diferencias con el Power BI:

- **Nro de cuenta**: el Power BI lo recortaba del texto de Empresa (": 42xxxx"). Ahora se lee del campo del cliente, que da lo mismo y cubre también las cuentas "B42…".
- **Tipo de posventa del relevamiento**: se toma de su caso directamente, no sólo cuando el caso está en la búsqueda 2560.
- **Instalaciones finalizadas**: cuenta instalaciones distintas (fecha inicio + fecha fin + cliente). El Power BI mostraba `Mín(Número)`.

## Puesta en marcha

### 1. Supabase

Correr `supabase/migracion_21_indicadores_area_posventa.sql` y después `migracion_26_indicadores_instalaciones.sql` en el SQL Editor. La 26 renombra `ind_posventa_caso` a `ind_caso_instalacion`: correrla y desplegar enseguida el servicio y las páginas. No volver a correr la 21 después de la 26, porque recrearía la tabla vieja vacía. Crea las secciones `indicadores-area` (mosaico) e `indicadores-posventa`, las tablas y las políticas RLS.

Permisos (Permisos por Área):

- **ver** en *Indicadores por Área* → ve el mosaico.
- **ver** en *Indicadores - Posventa* → ve los indicadores de Posventa.
- **editar** en *Indicadores - Posventa* → botón **Actualizar ahora** e historial.

### 2. NetSuite

Misma integración M2M que informe-mkt-api ("SP Servicios internos M2M", rol **SP WEB SERVICE INTEGRATION**). Se puede reutilizar su certificado o subir uno propio. El rol necesita además, en Ver:

- **Casos** (Listas > Casos / Soporte).
- El registro personalizado **Relevamiento Posventa** (`customrecord_ap_sp_relevamiento_posventa`): en el tipo de registro, Permisos, agregar el rol.

### 3. GHL

- Contactos con etiqueta de encuesta: `GHL_API_TOKEN`, el mismo de informe-mkt-api (`contacts.readonly`).
- Respuestas de las encuestas (objeto `custom_objects.encuestas`, campos `contact_id`, `cliente_nombre`, `encuesta`, `nro_pregunta`, `respuesta`): `GHL_OBJETOS_API_TOKEN`, de la integración que tiene `objects/record.readonly`. El token de informe-mkt-api responde 401 sobre objetos aunque la integración muestre el scope.

### 4. Prueba desde la PC

Con el `.env` completo (copiar `.env.example`):

```
python probar_posventa.py
```

Muestra los totales por mes, las propiedades del objeto de encuestas de GHL y deja todo en `salida_prueba/`. No toca Supabase.

Números de referencia de NetSuite al 07/10/2026 (para comparar con la página después de la primera carga):

| Mes | Relevamientos | Instalaciones finalizadas |
|---|---|---|
| 2026-07 | 35 | 33 |
| 2026-08 | 40 | 64 |
| 2026-09 | 48 | 69 |

Acciones (total): Control de calidad 240, Evaluación de satisfacción 134, Comunicación Técnico 132, Instrucción Cliente 70, Asistencia Ventas 46.

### 5. Coolify

Igual que informe-mkt-api: **otra aplicación** del mismo repo.

1. New Resource → repo `web_interna_sp`, rama `main`.
2. Build Pack **Dockerfile**, Base Directory **`/servicios/indicadores-api`**, puerto **8000**, health check `/health`.
3. Variables de entorno (solo Production): las del `.env.example`, con dos diferencias respecto de la PC:
   - `SUPABASE_URL=http://supabase-kong-v110q1hu5ftsmc0zxn2pxrxs:8000` (dirección interna). Con la URL pública el contenedor falla con `SSLV3_ALERT_HANDSHAKE_FAILURE`.
   - `NETSUITE_PRIVATE_KEY`: cargarla sola con **+ Add**, no en el Developer view (ahí se corta en el primer salto de línea). Valor: el mismo de informe-mkt-api, o la salida de `clave_una_linea.py`. No cargar `NETSUITE_PRIVATE_KEY_PATH`.
4. Poner el dominio en `API_BASE_URL` de `pages/indicadores-area/posventa.html`. Hoy dice `https://indicadores-api.200.5.196.50.sslip.io`.
5. Watch Paths: `servicios/indicadores-api/**`.

**Tarea programada** (opcional; por ahora no se usa, la actualización es manual con el botón). Para activarla, Scheduled Tasks → Add:

- Command: `python -m app.corrida_programada`
- Frequency: `0 16 * * 1-5` si el servidor está en hora de Argentina, `0 19 * * 1-5` si está en UTC.

Necesita un usuario técnico de Supabase (`INDICADORES_BOT_EMAIL` / `INDICADORES_BOT_PASSWORD`) con permiso **editar** en *Indicadores - Posventa*. Puede ser el mismo usuario técnico del Informe MKT.

Antes de las áreas, la corrida le pide a `datos-comunes-api` que traiga los presupuestos y OV modificados (`app/capa_comun.py`, igual que `informe-mkt-api`), con `DATOS_COMUNES_API_URL` = dirección interna de `datos-comunes-api` (`http://<contenedor>:8000`). Para eso el usuario técnico necesita también permiso **editar** en *Datos comunes*. Si falla, las áreas se actualizan igual y la tarea termina con error.

## Sumar un área

1. `app/areas/<area>.py` con `SECCION` y `actualizar(token, corrida_id, log, paso)`; registrarlo en `app/areas/__init__.py`.
2. Migración con la sección `indicadores-<area>` y sus tablas `ind_<area>_*` (mismo esquema de RLS).
3. Si usa tablas comunes, insertar en `ind_tabla_area` las filas (tabla, área).
4. `pages/indicadores-area/<area>.html` y una entrada en `INDICADORES_AREAS` de `js/indicadores-area.js`.
