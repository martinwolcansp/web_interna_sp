# Base de datos — Web Interna SP

Documentación de la estructura de la base de datos de la Web Interna de SP Seguridad Privada, generada desde la base en vivo el **2026-12-29**.

## Para quien lea este documento (persona o Claude)

- La base es **Supabase self-hosted en Coolify** (PostgreSQL 15.8). Todo está en el esquema `public`; los usuarios viven en `auth.users` (Supabase Auth, login con Google Workspace).
- Hay **56 tablas**, **7 vistas** y **30 funciones** propias. Extensiones: pg_graphql 1.5.11, pg_net 0.14.0, pg_stat_statements 1.10, pgcrypto 1.3, pgjwt 0.2.0, supabase_vault 0.3.1, uuid-ossp 1.1.
- **Todas las tablas tienen RLS activa.** El sitio (HTML + JS) consulta Supabase directo con la sesión del usuario. Los servicios Python también usan la anon key con el token del usuario que apretó el botón (o de un usuario técnico en las corridas programadas), así que el RLS aplica igual para ellos.
- Las tablas se agrupan por **módulo** según su prefijo. Cada módulo explica qué datos guarda, quién los escribe, quién los lee y sus relaciones (diagrama Mermaid). Después viene el detalle de columnas de cada tabla.
- En los diagramas, línea continua = FK declarada en la base; línea punteada = relación **lógica** (se cruza por ese campo, pero no hay FK).
- Las descripciones de columnas salen de los comentarios de la base (`COMMENT ON`). Si una columna no tiene descripción, es porque la base no la tiene.
- La estructura se cambia **solo con archivos de migración** en `supabase/` (`AAAAMMDD_HHMM_descripcion.sql`; las más viejas, `migracion_NN_*.sql`), registrados en `schema_migraciones`. `schema.sql` es el esquema inicial y **no** refleja el estado actual: para eso está este documento.

## Convenciones que se repiten

| Convención | Significado |
|---|---|
| `ns_id`, `*_ns_id`, `id_interno`, `caso_id`, `ov_id` (bigint) | ID interno del registro en NetSuite. |
| `entity_id`, `numero`, `nro_cliente` (text) | Número visible en NetSuite (ej. `C18456`, `CAS_xxxxx`). |
| `ghl_contact_id`, `contact_id` (text) | ID del contacto en GoHighLevel. Es la clave que une NetSuite y GHL. |
| `id_cliente_crm` | ID del cliente en el CRM, tal como sale en la búsqueda de NetSuite. |
| `corrida_id` → `*_corrida` | Ejecución del servicio que cargó o actualizó la fila. Cada módulo tiene su tabla de corridas (`estado`: en_curso / ok / error; `origen`: manual / automatica / auditoria). |
| `vigente` (bool) | `false` = el registro dejó de venir de la fuente. No se borra, para no perder historia. |
| `datos`, `crudo`, `fila` (jsonb) | Registro original completo de la fuente; las columnas sueltas son solo las que se usan para filtrar o cruzar. |
| `actualizado_en`, `creado_en` | Marcas de tiempo (timestamptz, zona UTC; el sitio muestra hora de Argentina). |
| `unidad_negocio` / `unidad_comercial` / `categoria` | Clasificación comercial de NetSuite (`class`, `custbody_mw_sp_unidad_comercial`, `custbody_3k_categoria`). |

## Modelo de permisos (resumen)

1. Cada usuario tiene un perfil (`perfiles`) con un área (`areas`), un flag `activo` y un flag `es_superadmin`.
2. Cada pantalla o mosaico del sitio es una sección (`secciones`, `id` = slug usado en el sitio).
3. `permisos_area_seccion` dice qué área puede `ver` o `editar` cada sección.
4. Las políticas RLS llaman a `fn_tiene_permiso('<seccion>', 'ver'|'editar')`. Superadmin activo = acceso total; usuario inactivo = sin acceso.

Secciones definidas (según seeds y migraciones; no todas tienen tablas propias): `pizarra`, `mapa-servicios`, `sector-comunicaciones`, `organigrama`, `procesos-operativos`, `permisos-area`, `monitor-areas`, `integracion-ghl-ns`, `monitor-nuevos-clientes`, `informes-mkt`, `comisiones`, `comunicacion-receptoras`, `clientes-activos`, `clientes-segmentacion`, `clientes-bajas`, `clientes-contactos`, `indicadores-area`, `indicadores-posventa`, `indicadores-instalaciones`, `indicadores-ampliaciones`, `indicadores-comunicaciones`, `indicadores-servicio-tecnico`.

## Índice de tablas

- **1. Base de la intranet: usuarios, áreas, secciones y permisos:** `perfiles`, `areas`, `secciones`, `permisos_area_seccion`, `schema_migraciones`
- **2. Pizarra institucional (novedades):** `novedades`, `categorias_novedades`, `novedades_areas`, `novedades_leidas`
- **3. Fichas de producto (CMS):** `fichas`, `ficha_versiones`
- **4. Clientes activos (`cli_*`) y contactos ByKom (`cnt_*`):** `cli_corrida`, `cli_cliente`, `cli_establecimiento`, `cli_baja`, `cnt_carga`, `cnt_bykom_cuenta`, `cnt_bykom_contacto`, `cnt_evento`, `cnt_propuesta`
- **5. Indicadores por Área (`ind_*`):** `ind_corrida`, `ind_tabla_area`, `ind_caso_instalacion`, `ind_caso_ov`, `ind_equivalencia_tipo_proyecto`, `ind_servicio_tecnico_caso`, `ind_posventa_relevamiento`, `ind_posventa_encuesta`, `ind_posventa_prioridad`
- **6. Informe MKT (`informe_mkt_*`) y artículos/transacciones de NetSuite (`ns_*`):** `informe_mkt_corrida`, `informe_mkt_dia_cargado`, `informe_mkt_ghl_contacto`, `informe_mkt_ghl_oportunidad`, `informe_mkt_ghl_cita`, `informe_mkt_conversacion`, `informe_mkt_ns_cliente`, `informe_mkt_ns_oportunidad`, `ns_sincronizacion`, `ns_articulo`, `ns_articulo_precio`, `ns_familia_articulo`, `ns_articulo_familia`, `ns_patron_categoria`, `ns_transaccion`, `ns_transaccion_linea`
- **7. Comisiones por vendedor (`comision_*`):** `comision_vendedor`, `comision_unidad`, `comision_abono`, `comision_porcentaje`, `comision_liquidacion`, `comision_liquidacion_vendedor`, `comision_liquidacion_linea`
- **8. Integración NetSuite ↔ GHL:** `contacto`, `oportunidad`, `integracion_estado`, `integration_events`
- **Vistas:** `comision_liquidacion_por_vendedor`, `ns_articulo_clasificado`, `v_cli_cliente`, `v_cli_compra`, `v_ind_caso_ov`, `v_ind_caso_ov_linea`, `v_mkt_presupuesto`

## 1. Base de la intranet: usuarios, áreas, secciones y permisos

Núcleo de autenticación y permisos. El login es con Google Workspace (Supabase Auth). Al crearse un usuario en `auth.users`, la función `fn_alta_perfil_nuevo` (trigger sobre `auth.users`, fuera del esquema relevado) crea su fila en `perfiles` con `activo = false`; un superadmin le asigna área y lo activa.

Los permisos se otorgan **por área y por sección**: un usuario ve o edita una sección si su área tiene la fila correspondiente en `permisos_area_seccion` (`editar` implica `ver`). Todo pasa por `fn_tiene_permiso(seccion, nivel)`, que usan casi todas las políticas RLS.

- **Escriben:** `pages/admin.html` / `panel-admin.html` (perfiles), `pages/permisos-area.html` vía `fn_aplicar_matriz_permisos` (superadmin). `areas` y `secciones` se cargan por seed/migración.
- **Leen:** todo el sitio (`js/auth.js`, `page-guard.js`, `home.js`).

```mermaid
erDiagram
    AUTH_USERS ||--|| perfiles : "id"
    areas ||--o{ perfiles : "area_id"
    areas ||--o{ areas : "parent_id"
    areas ||--o{ permisos_area_seccion : "area_id"
    secciones ||--o{ permisos_area_seccion : "seccion_id"
```

### Tablas

#### `perfiles`

Perfil de cada usuario logueado. activo=false hasta que un superadmin le asigna área/rol (alta manual, Fase 5). Mientras activo=false, no tiene permisos.

PK: `id` · ~18 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no |  | PK; FK → `auth.users.id`, cascade |  |
| `nombre` | text | sí |  |  |  |
| `email` | text | sí |  |  |  |
| `area_id` | text | sí |  | FK → `areas.id`, set null |  |
| `nivel` | text | no | `'colaborador'::text` |  |  |
| `es_superadmin` | bool | no | `false` |  |  |
| `activo` | bool | no | `false` |  |  |
| `creado_en` | timestamptz | no | `now()` |  |  |
| `apellido` | text | sí |  |  | Autocompletado desde Google (family_name) en el primer login; editable por el superadmin. |
| `legajo` | text | sí |  |  | No viene de Google. Se carga a mano desde el panel de superadmin (o import de RRHH, a definir) — ver Adenda 2 de la propuesta. |
| `foto_url` | text | sí |  |  | Autocompletado desde Google (avatar_url/picture) en el primer login. |

- CHECK: `((nivel = ANY (ARRAY['colaborador'::text, 'responsable'::text])))`

**Acceso (RLS):** Lee: superadmin o el propio usuario. Escribe: superadmin (UPDATE/DELETE).

#### `areas`

Mirror del organigrama institucional. Fuente: js/organigrama-data.js. Un usuario pertenece a un área; los permisos se otorgan por área.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `nombre` | text | no |  |  |  |
| `parent_id` | text | sí |  | FK → `areas.id`, set null |  |
| `tipo` | text | no |  |  |  |
| `responsable` | text | sí |  |  |  |
| `cargo` | text | sí |  |  |  |

- CHECK: `((tipo = ANY (ARRAY['box'::text, 'item'::text])))`

**Acceso (RLS):** Lee: cualquier usuario logueado. Escribe: superadmin (ALL).

#### `secciones`

Cada mosaico del home (Mapa de Servicios, Sector Comunicaciones, Directorio de Áreas) y la sección general (pizarra). id coincide con el slug usado en el sitio.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `nombre` | text | no |  |  |  |
| `tipo` | text | no |  |  |  |

- CHECK: `((tipo = ANY (ARRAY['mosaico'::text, 'general'::text])))`

**Acceso (RLS):** Lee: cualquier usuario logueado. Escribe: superadmin (ALL).

#### `permisos_area_seccion`

Permiso "editar" implica "ver". La pizarra institucional (general) se maneja aparte: ver es libre para cualquier autenticado, editar sí pasa por esta tabla.

PK: `area_id`, `seccion_id`, `nivel_acceso` · ~57 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `area_id` | text | no |  | PK; FK → `areas.id`, cascade |  |
| `seccion_id` | text | no |  | PK; FK → `secciones.id`, cascade |  |
| `nivel_acceso` | text | no |  | PK |  |

- CHECK: `((nivel_acceso = ANY (ARRAY['ver'::text, 'editar'::text])))`

**Acceso (RLS):** Lee: `permisos-area` (ver). Escribe: superadmin (ALL).

#### `schema_migraciones`

Migraciones de supabase/ aplicadas en esta base. Cada migración se registra al final con fn_registrar_migracion. Antes de un pase, comparar con producción para saber qué falta correr.

PK: `archivo`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `archivo` | text | no |  | PK | Nombre del archivo en supabase/ (ej. 20261222_2000_vendedor_ghl.sql). |
| `descripcion` | text | sí |  |  |  |
| `aplicada_en` | timestamptz | no | `now()` |  | Primera vez que se corrió en esta base. |
| `ultima_ejecucion` | timestamptz | no | `now()` |  | Última vez que se corrió (las migraciones se pueden correr más de una vez). |
| `ejecuciones` | int | no | `1` |  | Cuántas veces se corrió en esta base. |
| `registrada_por` | text | no | `CURRENT_USER` |  | Rol de base de datos que la corrió (desde Studio suele ser postgres). |

**Acceso (RLS):** Lee: superadmin.

## 2. Pizarra institucional (novedades)

Publicaciones del home. Una novedad sin filas en `novedades_areas` es para todas las áreas; con filas, solo para esas áreas. Las de categoría `publica` se muestran sin login (`fn_novedades_publicas`).

- **Escribe:** `pages/pizarra-editor.html` (permiso `pizarra` editar).
- **Leen:** `index.html` / `js/home.js` (`fn_mis_novedades`, `fn_novedades_publicas`), `pages/novedad.html` (`fn_novedad_detalle`, `fn_marcar_leida`).

```mermaid
erDiagram
    categorias_novedades ||--o{ novedades : "categoria_id"
    perfiles ||--o{ novedades : "autor_id"
    novedades ||--o{ novedades_areas : "novedad_id"
    areas ||--o{ novedades_areas : "area_id"
    novedades ||--o{ novedades_leidas : "novedad_id"
    perfiles ||--o{ novedades_leidas : "usuario_id"
```

### Tablas

#### `novedades`

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `titulo` | text | no |  |  |  |
| `cuerpo` | text | no |  |  |  |
| `autor_id` | uuid | sí |  | FK → `perfiles.id`, set null |  |
| `publicado_en` | timestamptz | no | `now()` |  |  |
| `vigente_hasta` | timestamptz | sí |  |  |  |
| `categoria_id` | text | no |  | FK → `categorias_novedades.id` |  |

**Acceso (RLS):** Lee: `fn_puede_ver_novedad` (filtro por área). Escribe: `pizarra` (editar) o el propio usuario (DELETE/UPDATE); `pizarra` (editar) (INSERT).

#### `categorias_novedades`

Catálogo de categorías de la pizarra institucional (Novedades, Vacaciones, Feriados, etc.). Gestionado por el superadmin desde el editor de la pizarra.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `nombre` | text | no |  |  |  |
| `orden` | int | no | `0` |  |  |

**Acceso (RLS):** Lee: cualquier usuario logueado. Escribe: superadmin (ALL).

#### `novedades_areas`

Filtro de audiencia por área para una novedad. Sin filas = todas las áreas.

PK: `novedad_id`, `area_id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `novedad_id` | uuid | no |  | PK; FK → `novedades.id`, cascade |  |
| `area_id` | text | no |  | PK; FK → `areas.id`, cascade |  |

**Acceso (RLS):** Lee: cualquier usuario logueado. Escribe: `pizarra` (editar) (ALL).

#### `novedades_leidas`

Sostiene el indicador de "notificaciones pendientes": lo no leído por el usuario logueado es novedades vigentes que no tienen fila acá.

PK: `usuario_id`, `novedad_id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `usuario_id` | uuid | no |  | PK; FK → `perfiles.id`, cascade |  |
| `novedad_id` | uuid | no |  | PK; FK → `novedades.id`, cascade |  |
| `leido_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: el propio usuario. Escribe: el propio usuario (ALL).

## 3. Fichas de producto (CMS)

Contenido de las fichas de Mapa de Servicios y de la ficha Eje 3 de Sector Comunicaciones. Cada ficha tiene N versiones; cada versión guarda las 7 pestañas del renderer como jsonb (`general`, `equipamiento`, `precios`, `proceso`, `faq`, `competencia`, `areas`). El permiso se hereda de `fichas.seccion_id`.

- **Escribe:** `pages/fichas-editor.html` (`js/fichas-editor.js`).
- **Leen:** `js/fichas-data-loader.js` + `js/ficha-renderer.js` (mapa de servicios, sector comunicaciones).

```mermaid
erDiagram
    secciones ||--o{ fichas : "seccion_id"
    fichas ||--o{ ficha_versiones : "ficha_id"
```

### Tablas

#### `fichas`

Catálogo de fichas de producto (Mapa de Servicios + ficha Eje 3 de Sector Comunicaciones). Cada ficha tiene 1..N versiones en ficha_versiones.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `seccion_id` | text | no |  | FK → `secciones.id`, cascade | Gatea permisos: mapa-servicios para las fichas del mapa, sector-comunicaciones para la ficha de Eje 3. |
| `nombre` | text | no |  |  |  |
| `badge` | text | sí |  |  |  |
| `creado_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: la sección dueña de la ficha (`fichas.seccion_id`) (ver). Escribe: la sección dueña de la ficha (`fichas.seccion_id`) (editar) (ALL).

#### `ficha_versiones`

Una fila por versión histórica de una ficha (hoy: js/fichas/versiones/*.js). Las 7 columnas jsonb son las 7 pestañas que arma ficha-renderer.js.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `ficha_id` | text | no |  | FK → `fichas.id`, cascade |  |
| `version_key` | text | no |  |  |  |
| `version_id` | text | sí |  |  |  |
| `version_desc` | text | sí |  |  |  |
| `nombre` | text | no |  |  |  |
| `badge` | text | sí |  |  |  |
| `version` | text | sí |  |  |  |
| `fecha` | text | sí |  |  |  |
| `autor` | text | sí |  |  |  |
| `lider_producto` | text | sí |  |  |  |
| `colaborador` | text | sí |  |  |  |
| `general` | jsonb | no | `'{}'::jsonb` |  |  |
| `equipamiento` | jsonb | no | `'{}'::jsonb` |  |  |
| `precios` | jsonb | no | `'{}'::jsonb` |  |  |
| `proceso` | jsonb | no | `'{}'::jsonb` |  |  |
| `faq` | jsonb | no | `'{}'::jsonb` |  |  |
| `competencia` | jsonb | no | `'{}'::jsonb` |  |  |
| `areas` | jsonb | no | `'{}'::jsonb` |  |  |
| `creado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- UNIQUE: `UNIQUE (ficha_id, version_key)`
- Índice `ficha_versiones_ficha_id_version_key_key` (btree): ficha_id, version_key
- Trigger `trg_touch_ficha_version` BEFORE UPDATE → `fn_touch_ficha_version()`

**Acceso (RLS):** Lee: la sección dueña de la ficha (`fichas.seccion_id`) (ver). Escribe: la sección dueña de la ficha (`fichas.seccion_id`) (editar) (ALL).

## 4. Clientes activos (`cli_*`) y contactos ByKom (`cnt_*`)

Foto de la cartera de clientes de NetSuite, para el mosaico **Clientes activos** (secciones `clientes-segmentacion`, `clientes-bajas`, `clientes-contactos`).

- `cli_cliente` es la tabla maestra (cliente principal de NetSuite, `ns_id` = ID interno). Sus establecimientos (subclientes, uno por cuenta ByKom) van en `cli_establecimiento`; sus compras (OV de productos desde 2022) se leen de la capa común con la vista `v_cli_compra`; las bajas mensuales en `cli_baja`.
- `cnt_*` guarda los exports de ByKom (cuentas y contactos) que se suben desde la página de Contactos; el archivo original queda en el bucket de Storage `bykom-exports`. `cnt_propuesta` es el resultado del cruce ByKom ↔ NetSuite: qué teléfono habría que cargar en cada cliente/establecimiento.
- **Nada se borra:** lo que deja de venir queda con `vigente = false`.
- **Escribe:** servicio `servicios/clientes-api` (Python), disparado desde los botones de cada informe. Cada ejecución queda en `cli_corrida`.
- **Leen:** `pages/clientes-activos/*.html` (directo a las tablas, a `v_cli_cliente` y a `fn_cli_sin_compra`).

```mermaid
erDiagram
    cli_corrida ||--o{ cli_cliente : "corrida_id"
    cli_cliente ||--o{ cli_establecimiento : "cliente_ns_id"
    cli_corrida ||--o{ cli_baja : "corrida_id"
    cli_corrida ||--o{ cnt_propuesta : "corrida_id"
    cnt_carga ||--o{ cnt_bykom_cuenta : "carga_id"
    cnt_carga ||--o{ cnt_bykom_contacto : "carga_id"
    cnt_carga ||--o{ cnt_evento : "carga_id"
    cli_establecimiento }o..o| cnt_bykom_cuenta : "id_bykom = order_id (lógica)"
    cli_establecimiento ||..o{ cli_baja : "ns_id = establecimiento_ns_id (lógica)"
    cli_cliente }o..o| contacto : "ghl_contact_id (lógica)"
```

### Tablas

#### `cli_corrida`

Corridas de actualizacion de Clientes activos (servicio clientes-api). informe = sufijo de la seccion clientes-<informe>.

PK: `id` · ~34 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `informe` | text | no |  |  |  |
| `periodo` | date | sí |  |  |  |
| `estado` | text | no | `'en_curso'::text` |  |  |
| `origen` | text | no | `'manual'::text` |  |  |
| `paso` | text | sí |  |  |  |
| `mensaje` | text | sí |  |  |  |
| `stats` | jsonb | no | `'{}'::jsonb` |  |  |
| `log` | text | sí |  |  |  |
| `iniciado_por` | uuid | sí | `uid()` |  |  |
| `iniciado_en` | timestamptz | no | `now()` |  |  |
| `finalizado_en` | timestamptz | sí |  |  |  |
| `iniciado_por_nombre` | text | sí |  |  | Nombre y apellido (o email) de quien disparó la corrida. Lo completa trg_corrida_usuario; no se edita desde la web. |

- CHECK: `((estado = ANY (ARRAY['en_curso'::text, 'ok'::text, 'error'::text])))`
- CHECK: `((informe = ANY (ARRAY['segmentacion'::text, 'bajas'::text, 'contactos'::text])))`
- CHECK: `((origen = ANY (ARRAY['manual'::text, 'automatica'::text])))`
- Índice `cli_corrida_una_en_curso` (btree): informe) WHERE (estado = 'en_curso'::text
- Índice `cli_corrida_informe_fin` (btree): informe, estado, finalizado_en DESC
- Trigger `trg_corrida_usuario` BEFORE INSERT OR UPDATE → `fn_corrida_usuario()`

**Acceso (RLS):** Lee: `clientes-<informe>` o `clientes-contactos` (ver). Escribe: `clientes-<informe>` (UPDATE/DELETE/INSERT).

#### `cli_cliente`

Clientes de NetSuite (cliente principal, sin parent). Tabla maestra del mosaico Clientes activos: los datos que se agreguen van en tablas hijas cli_<tema> con FK a ns_id.

PK: `ns_id` · ~12.189 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `ns_id` | bigint | no |  | PK |  |
| `entity_id` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `es_persona` | bool | sí |  |  |  |
| `ghl_contact_id` | text | sí |  |  |  |
| `telefono` | text | sí |  |  |  |
| `telefono_movil` | text | sí |  |  |  |
| `email` | text | sí |  |  |  |
| `direccion` | text | sí |  |  |  |
| `localidad` | text | sí |  |  |  |
| `provincia` | text | sí |  |  |  |
| `cp` | text | sí |  |  |  |
| `fecha_creacion` | date | sí |  |  |  |
| `estado_ns` | text | sí |  |  |  |
| `inactivo` | bool | no | `false` |  |  |
| `datos` | jsonb | no | `'{}'::jsonb` |  |  |
| `vigente` | bool | no | `true` |  | false si el cliente no vino en la ultima actualizacion (eliminado o fuera del criterio en NetSuite). No se borra para no perder lo que cuelgue de el. |
| `corrida_id` | uuid | sí |  | FK → `cli_corrida.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `telefono_car` | text | sí |  |  |  |
| `celular` | text | sí |  |  | altphone de NetSuite: en SP es el celular (mobilephone no se usa). Su caracteristica va en celular_car. |
| `celular_car` | text | sí |  |  |  |
| `telefono2` | text | sí |  |  |  |
| `telefono2_car` | text | sí |  |  |  |

- Índice `cli_cliente_ghl_idx` (btree): ghl_contact_id
- Índice `cli_cliente_entity_idx` (btree): entity_id
- Índice `cli_cliente_localidad_idx` (btree): localidad

**Acceso (RLS):** Lee: `clientes-segmentacion` (ver) o `clientes-bajas` (ver) o `clientes-contactos` (ver). Escribe: `clientes-segmentacion` (editar) (ALL).

#### `cli_establecimiento`

Establecimientos (subclientes de NetSuite, uno por cuenta ByKom) de cada cliente de cli_cliente.

PK: `ns_id` · ~14.140 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `ns_id` | bigint | no |  | PK |  |
| `cliente_ns_id` | bigint | no |  | FK → `cli_cliente.ns_id`, cascade |  |
| `parent_ns_id` | bigint | sí |  |  |  |
| `entity_id` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `nro_cuenta` | text | sí |  |  |  |
| `id_bykom` | text | sí |  |  |  |
| `fecha_activacion` | date | sí |  |  |  |
| `tipo_monitoreo` | text | sí |  |  |  |
| `tipo_cliente` | text | sí |  |  |  |
| `estado_servicio` | text | sí |  |  |  |
| `activo` | bool | sí |  |  |  |
| `fecha_suspension` | timestamptz | sí |  |  |  |
| `motivo_baja` | text | sí |  |  |  |
| `telefono` | text | sí |  |  |  |
| `email` | text | sí |  |  |  |
| `direccion` | text | sí |  |  |  |
| `localidad` | text | sí |  |  |  |
| `provincia` | text | sí |  |  |  |
| `cp` | text | sí |  |  |  |
| `fecha_creacion` | date | sí |  |  |  |
| `inactivo` | bool | no | `false` |  |  |
| `datos` | jsonb | no | `'{}'::jsonb` |  |  |
| `vigente` | bool | no | `true` |  |  |
| `corrida_id` | uuid | sí |  | FK → `cli_corrida.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `telefono_car` | text | sí |  |  |  |
| `celular` | text | sí |  |  | altphone de NetSuite: en SP es el celular (mobilephone no se usa). Su caracteristica va en celular_car. |
| `celular_car` | text | sí |  |  |  |
| `telefono2` | text | sí |  |  |  |
| `telefono2_car` | text | sí |  |  |  |

- Índice `cli_establecimiento_cliente_idx` (btree): cliente_ns_id
- Índice `cli_establecimiento_cuenta_idx` (btree): nro_cuenta
- Índice `cli_establecimiento_estado_idx` (btree): estado_servicio

**Acceso (RLS):** Lee: `clientes-segmentacion` (ver) o `clientes-bajas` (ver) o `clientes-contactos` (ver). Escribe: `clientes-segmentacion` (editar) (ALL).

#### `cli_baja`

Foto de las bajas por mes. Una fila por establecimiento y fecha de suspension. Si en una actualizacion posterior el registro ya no cumple el criterio, queda vigente = false con su estado_actual (no se borra).

PK: `establecimiento_ns_id`, `fecha_suspension` · ~480 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `establecimiento_ns_id` | bigint | no |  | PK |  |
| `fecha_suspension` | timestamptz | no |  | PK |  |
| `periodo` | date | no |  |  |  |
| `cliente_ns_id` | bigint | sí |  |  |  |
| `entity_id` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `nombre_establecimiento` | text | sí |  |  |  |
| `nro_cuenta` | text | sí |  |  |  |
| `direccion` | text | sí |  |  |  |
| `localidad` | text | sí |  |  |  |
| `fecha_activacion` | date | sí |  |  |  |
| `tipo_cliente` | text | sí |  |  |  |
| `estado_servicio` | text | sí |  |  |  |
| `estado_actual` | text | sí |  |  |  |
| `motivo_baja` | text | sí |  |  |  |
| `comentarios_motivo` | text | sí |  |  |  |
| `comentarios` | text | sí |  |  |  |
| `fecha_inicio_suspension` | date | sí |  |  |  |
| `duracion_suspension` | numeric | sí |  |  |  |
| `dias_suspendido` | int | sí |  |  |  |
| `telefono` | text | sí |  |  |  |
| `email` | text | sí |  |  |  |
| `categoria` | text | sí |  |  |  |
| `vigente` | bool | no | `true` |  |  |
| `primera_captura_en` | timestamptz | no | `now()` |  |  |
| `ultima_captura_en` | timestamptz | no | `now()` |  |  |
| `datos` | jsonb | no | `'{}'::jsonb` |  |  |
| `corrida_id` | uuid | sí |  | FK → `cli_corrida.id`, set null |  |

- Índice `cli_baja_periodo_idx` (btree): periodo
- Índice `cli_baja_cliente_idx` (btree): cliente_ns_id
- Índice `cli_baja_cuenta_idx` (btree): nro_cuenta

**Acceso (RLS):** Lee: `clientes-bajas` (ver). Escribe: `clientes-bajas` (editar) (ALL).

#### `cnt_carga`

Archivos de ByKom subidos desde la pestaña Clientes activos + contactos. El archivo queda como respaldo en Storage (bucket bykom-exports).

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `tipo` | text | no |  |  |  |
| `archivo` | text | no |  |  |  |
| `ruta` | text | sí |  |  |  |
| `bytes` | bigint | sí |  |  |  |
| `filas` | int | sí |  |  |  |
| `estado` | text | no | `'en_curso'::text` |  |  |
| `mensaje` | text | sí |  |  |  |
| `stats` | jsonb | no | `'{}'::jsonb` |  |  |
| `subido_por` | uuid | sí | `uid()` |  |  |
| `subido_por_nombre` | text | sí |  |  |  |
| `subido_en` | timestamptz | no | `now()` |  |  |
| `procesado_en` | timestamptz | sí |  |  |  |

- CHECK: `((estado = ANY (ARRAY['en_curso'::text, 'ok'::text, 'error'::text])))`
- CHECK: `((tipo = ANY (ARRAY['cuentas'::text, 'contactos'::text])))`
- Índice `cnt_carga_tipo_idx` (btree): tipo, subido_en DESC

**Acceso (RLS):** Lee: `clientes-contactos` (ver). Escribe: `clientes-contactos` (editar) (ALL).

#### `cnt_bykom_cuenta`

Cuentas de monitoreo de ByKom (export Clientes cuenta). order_id = custentity_3k_id_bykom del establecimiento en NetSuite.

PK: `order_id` · ~10.964 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `order_id` | text | no |  | PK |  |
| `id_cl` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `nombre_dos` | text | sí |  |  |  |
| `nombre_mix` | text | sí |  |  |  |
| `domicilio` | text | sí |  |  |  |
| `ciudad` | text | sí |  |  |  |
| `estado` | text | sí |  |  |  |
| `deshabilitada` | bool | no | `false` |  |  |
| `ultima_senal` | timestamptz | sí |  |  |  |
| `datos` | jsonb | no | `'{}'::jsonb` |  |  |
| `carga_id` | uuid | sí |  | FK → `cnt_carga.id`, set null |  |
| `vigente` | bool | no | `true` |  |  |
| `primera_carga_en` | timestamptz | no | `now()` |  |  |
| `no_vigente_desde` | timestamptz | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- Índice `cnt_bykom_cuenta_idcl_idx` (btree): id_cl

**Acceso (RLS):** Lee: `clientes-contactos` (ver). Escribe: `clientes-contactos` (editar) (ALL).

#### `cnt_bykom_contacto`

Contactos de ByKom (export Clientes contactos): lista de llamadas de cada cuenta. La cuenta sale del ultimo token de nombre_dos (convencion de ByKom).

PK: `order_id` · ~142.933 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `order_id` | text | no |  | PK |  |
| `cuenta` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `nombre_dos` | text | sí |  |  |  |
| `telefonos` | text | sí |  |  |  |
| `email` | text | sí |  |  |  |
| `modificado_en` | timestamptz | sí |  |  |  |
| `generico` | bool | no | `false` |  |  |
| `titular` | bool | no | `false` |  |  |
| `telefonos_norm` | jsonb | no | `'[]'::jsonb` |  |  |
| `datos` | jsonb | no | `'{}'::jsonb` |  |  |
| `carga_id` | uuid | sí |  | FK → `cnt_carga.id`, set null |  |
| `vigente` | bool | no | `true` |  |  |
| `primera_carga_en` | timestamptz | no | `now()` |  |  |
| `no_vigente_desde` | timestamptz | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- Índice `cnt_bykom_contacto_cuenta_idx` (btree): cuenta

**Acceso (RLS):** Lee: `clientes-contactos` (ver). Escribe: `clientes-contactos` (editar) (ALL).

#### `cnt_evento`

Cambios detectados al comparar una carga de ByKom con la anterior. Sirve de aviso: una cuenta o un contacto eliminado no se borra de cnt_*, queda vigente = false.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no | `nextval('cnt_evento_id_seq'::regclass)` | PK |  |
| `carga_id` | uuid | sí |  | FK → `cnt_carga.id`, cascade |  |
| `tipo` | text | no |  |  |  |
| `cuenta` | text | sí |  |  |  |
| `order_id` | text | sí |  |  |  |
| `detalle` | jsonb | no | `'{}'::jsonb` |  |  |
| `creado_en` | timestamptz | no | `now()` |  |  |

- CHECK: `((tipo = ANY (ARRAY['cuenta_nueva'::text, 'cuenta_eliminada'::text, 'cuenta_deshabilitada'::text, 'cuenta_habilitada'::text, 'contacto_nuevo'::text, 'contacto_eliminado'::text, 'telefono_cambiado'::text])))`
- Índice `cnt_evento_carga_idx` (btree): carga_id, tipo

**Acceso (RLS):** Lee: `clientes-contactos` (ver). Escribe: `clientes-contactos` (editar) (ALL).

#### `cnt_propuesta`

Telefono propuesto por ByKom para cada registro de NetSuite y campo. incluir = va al CSV de actualizacion (por defecto solo accion completar; distinto se marca a mano despues de revisarlo).

PK: `ns_id`, `campo` · ~46.999 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `ns_id` | bigint | no |  | PK |  |
| `campo` | text | no |  | PK |  |
| `tipo_registro` | text | no |  |  |  |
| `cliente_ns_id` | bigint | sí |  |  |  |
| `entity_id` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `cuenta` | text | sí |  |  |  |
| `actual_car` | text | sí |  |  |  |
| `actual_num` | text | sí |  |  |  |
| `propuesto_car` | text | sí |  |  |  |
| `propuesto_num` | text | sí |  |  |  |
| `accion` | text | no |  |  |  |
| `fuente_contacto` | text | sí |  |  |  |
| `fuente_nombre` | text | sí |  |  |  |
| `es_titular` | bool | sí |  |  |  |
| `incluir` | bool | no | `false` |  |  |
| `revisado_por` | uuid | sí |  |  |  |
| `revisado_en` | timestamptz | sí |  |  |  |
| `corrida_id` | uuid | sí |  | FK → `cli_corrida.id`, set null |  |
| `generado_en` | timestamptz | no | `now()` |  |  |

- CHECK: `((accion = ANY (ARRAY['completar'::text, 'igual'::text, 'distinto'::text, 'sin_dato'::text, 'ya_no_en_bykom'::text])))`
- CHECK: `((campo = ANY (ARRAY['celular'::text, 'fijo'::text, 'telefono2'::text])))`
- CHECK: `((tipo_registro = ANY (ARRAY['cliente'::text, 'establecimiento'::text])))`
- Índice `cnt_propuesta_accion_idx` (btree): accion
- Índice `cnt_propuesta_cliente_idx` (btree): cliente_ns_id

**Acceso (RLS):** Lee: `clientes-contactos` (ver). Escribe: `clientes-contactos` (editar) (ALL).

## 5. Indicadores por Área (`ind_*`)

Datos de NetSuite (y encuestas de GHL) para los tableros de Posventa, Instalaciones, Ampliaciones, Comunicaciones y Servicio Técnico. Reemplazan los Power BI anteriores.

- Las tablas **comunes** (`ind_caso_instalacion`, `ind_caso_ov`, `ind_equivalencia_tipo_proyecto`) las usan varias áreas; la lista está en `ind_tabla_area` y de ahí sale el permiso (`fn_puede_tabla_indicadores`). La columna `alcance` indica qué área trajo cada fila, y cada área solo reescribe su alcance.
- `corrida_id` apunta a `ind_corrida`, pero **sin FK declarada**.
- **Escribe:** servicio `servicios/indicadores-api` (un módulo por área en `app/areas/`), manual o programado (`origen`).
- **Leen:** `pages/indicadores-area/*.html`.

```mermaid
erDiagram
    ind_corrida ||..o{ ind_caso_instalacion : "corrida_id (lógica)"
    ind_caso_instalacion ||..o{ ind_caso_ov : "caso_id (lógica)"
    ind_caso_ov }o..|| ns_transaccion : "ov_id = id (lógica; vistas v_ind_caso_ov y v_ind_caso_ov_linea)"
    ind_equivalencia_tipo_proyecto ||..o{ ind_caso_instalacion : "tipo_proyecto (lógica)"
    ind_posventa_prioridad ||..o{ ind_posventa_relevamiento : "prioridad_id (lógica)"
    ind_posventa_relevamiento }o..o| ind_posventa_encuesta : "id_cliente_ghl = contact_id (lógica)"
    ind_caso_instalacion ||..o{ ind_posventa_relevamiento : "caso_id (lógica)"
```

### Tablas

#### `ind_corrida`

Corridas de actualización de Indicadores por Área (servicio indicadores-api). area = sufijo de la sección indicadores-<area>.

PK: `id` · ~92 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `area` | text | no |  |  |  |
| `estado` | text | no | `'en_curso'::text` |  |  |
| `origen` | text | no | `'manual'::text` |  |  |
| `paso` | text | sí |  |  |  |
| `mensaje` | text | sí |  |  |  |
| `stats` | jsonb | no | `'{}'::jsonb` |  |  |
| `log` | text | sí |  |  |  |
| `iniciado_por` | uuid | sí | `uid()` |  |  |
| `iniciado_en` | timestamptz | no | `now()` |  |  |
| `finalizado_en` | timestamptz | sí |  |  |  |
| `iniciado_por_nombre` | text | sí |  |  | Nombre y apellido (o email) de quien disparó la corrida, tomado de perfiles al crearla. Lo completa trg_ind_corrida_usuario; no se edita desde la web. |

- CHECK: `((estado = ANY (ARRAY['en_curso'::text, 'ok'::text, 'error'::text])))`
- CHECK: `((origen = ANY (ARRAY['manual'::text, 'automatica'::text])))`
- Índice `ind_corrida_una_en_curso` (btree): area) WHERE (estado = 'en_curso'::text
- Índice `ind_corrida_area_fin` (btree): area, estado, finalizado_en DESC
- Trigger `trg_ind_corrida_usuario` BEFORE INSERT OR UPDATE → `fn_ind_corrida_usuario()`

**Acceso (RLS):** Lee: `indicadores-<area>`. Escribe: `indicadores-<area>` (UPDATE/DELETE/INSERT).

#### `ind_tabla_area`

Tablas comunes de Indicadores por Área y las áreas que las usan. Las políticas RLS de esas tablas dan acceso según esta lista.

PK: `tabla`, `area`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `tabla` | text | no |  | PK |  |
| `area` | text | no |  | PK |  |

**Acceso (RLS):** Lee: cualquier usuario logueado.

#### `ind_caso_instalacion`

Casos de instalación de NetSuite (búsqueda 2560). Tabla común: ver ind_tabla_area.

PK: `caso_id` · ~3.323 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `caso_id` | bigint | no |  | PK |  |
| `numero` | text | sí |  |  |  |
| `id_inst` | text | sí |  |  | Agrupa los casos de una misma instalación: fecha inicio + fecha fin + cliente; si todavía no se inició, fecha de creación + cliente. |
| `fecha_creacion` | date | sí |  |  |  |
| `fecha_inicio_inst` | date | sí |  |  |  |
| `fecha_fin_inst` | date | sí |  |  |  |
| `fecha_cerrada` | date | sí |  |  |  |
| `cliente_id` | bigint | sí |  |  |  |
| `cliente` | text | sí |  |  |  |
| `nro_cuenta` | text | sí |  |  |  |
| `tecnico` | text | sí |  |  |  |
| `tipo_proyecto` | text | sí |  |  |  |
| `estado_caso` | text | sí |  |  |  |
| `estado_instalacion` | text | sí |  |  |  |
| `tipo_posventa` | text | sí |  |  |  |
| `asignado_a` | text | sí |  |  |  |
| `corrida_id` | uuid | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `dias_reales_trabajo` | numeric | sí |  |  | custevent_ap_sp_dias_reales_trabajo: días de mano de obra reales del caso. |
| `tipo_trabajo` | text | sí |  |  | Tipo de proyecto sin "Alarma"; en Alarma Hogar/Comercio, deducido del título del presupuesto. |
| `tipo_trabajo_origen` | text | sí |  |  | tipo de proyecto / título del presupuesto / equivalencia |
| `unidad_comercial` | text | sí |  |  | custbody_mw_sp_unidad_comercial del presupuesto, de la oportunidad o de la equivalencia del tipo de proyecto. |
| `categoria` | text | sí |  |  | custbody_3k_categoria del presupuesto o de la oportunidad. |
| `clasificacion_origen` | text | sí |  |  | presupuesto / oportunidad / equivalencia (null = sin dato) |
| `alcance` | text | no | `'instalaciones'::text` |  | Qué área trae el caso: instalaciones (asignado 133, Posventa e Instalaciones), ampliaciones (232, unidades de negocio menos Comunicaciones) o comunicaciones (232, unidad Comunicaciones). Cada área borra sólo su alcance. |
| `unidad_negocio` | text | sí |  |  | Unidad de negocio (class) del presupuesto de origen, si no de la oportunidad, si no de la OV de productos. |
| `tipo_comunicacion` | text | sí |  |  | custbody_3k_tipo_comunicacion del presupuesto de origen, si no de la oportunidad, si no de la OV. |

- Índice `ind_caso_instalacion_numero` (btree): numero
- Índice `ind_caso_instalacion_fin` (btree): fecha_fin_inst
- Índice `ind_caso_instalacion_alcance` (btree): alcance

**Acceso (RLS):** Lee: áreas de `ind_tabla_area` (ver). Escribe: áreas de `ind_tabla_area` (editar) (ALL).

#### `ind_caso_ov`

Relación caso de instalación → OV de productos, con el alcance del área que la cargó. Los datos de la OV y sus líneas se leen de la capa común con v_ind_caso_ov y v_ind_caso_ov_linea.

PK: `caso_id`, `ov_id` · ~3.124 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `caso_id` | bigint | no |  | PK |  |
| `ov_id` | bigint | no |  | PK |  |
| `corrida_id` | uuid | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `alcance` | text | no | `'instalaciones'::text` |  | Alcance del caso (ver ind_caso_instalacion.alcance). |

- Índice `ind_caso_ov_alcance_idx` (btree): alcance, caso_id, ov_id
- Índice `ind_caso_ov_alcance` (btree): alcance

**Acceso (RLS):** Lee: áreas de `ind_tabla_area` (ver). Escribe: áreas de `ind_tabla_area` (editar) (ALL).

#### `ind_equivalencia_tipo_proyecto`

Equivalencias de tipos de proyecto viejos a tipo de trabajo y unidad comercial (Indicadores de Instalaciones).

PK: `tipo_proyecto`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `tipo_proyecto` | text | no |  | PK |  |
| `tipo_trabajo` | text | sí |  |  |  |
| `unidad_comercial` | text | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: áreas de `ind_tabla_area` (ver). Escribe: `indicadores-instalaciones` (editar) (ALL).

#### `ind_servicio_tecnico_caso`

Indicadores - Servicio Técnico: casos asignados a Servicio Técnico (indicadores-api, app/areas/servicio_tecnico.py).

PK: `caso_id` · ~17.179 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `caso_id` | bigint | no |  | PK |  |
| `numero` | text | sí |  |  |  |
| `titulo` | text | sí |  |  |  |
| `fecha_creacion` | date | sí |  |  |  |
| `fecha_cerrada` | date | sí |  |  |  |
| `cliente_id` | bigint | sí |  |  |  |
| `cliente` | text | sí |  |  |  |
| `nro_cuenta` | text | sí |  |  |  |
| `tecnico` | text | sí |  |  |  |
| `problema` | text | sí |  |  |  |
| `estado_caso` | text | sí |  |  |  |
| `categoria` | text | sí |  |  |  |
| `asignado_a` | text | sí |  |  |  |
| `corrida_id` | uuid | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `categoria_problema` | text | sí |  |  |  |
| `categoria_origen` | text | sí |  |  |  |
| `vuelta_planificada` | bool | no | `false` |  |  |
| `problema_st` | text | sí |  |  |  |

- Índice `ind_servicio_tecnico_caso_cliente` (btree): cliente_id, fecha_creacion
- Índice `ind_servicio_tecnico_caso_fecha` (btree): fecha_creacion

**Acceso (RLS):** Lee: `indicadores-servicio-tecnico` (ver). Escribe: `indicadores-servicio-tecnico` (editar) (ALL).

#### `ind_posventa_relevamiento`

PK: `relevamiento_id` · ~461 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `relevamiento_id` | bigint | no |  | PK |  |
| `fecha_creacion` | date | sí |  |  |  |
| `caso_id` | bigint | sí |  |  |  |
| `numero_caso` | text | sí |  |  |  |
| `empresa` | text | sí |  |  |  |
| `nro_cuenta` | text | sí |  |  |  |
| `es_obra_construccion` | bool | sí |  |  |  |
| `aplica_normativa` | bool | sí |  |  |  |
| `realizo` | text | sí |  |  |  |
| `acciones` | text[] | no | `'{}'::text[]` |  |  |
| `motivos_variacion_mo` | text | sí |  |  |  |
| `comentarios` | text | sí |  |  |  |
| `tipo_posventa` | text | sí |  |  |  |
| `corrida_id` | uuid | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `id_cliente_ghl` | text | sí |  |  | custentity_ghl_contact_id del cliente del caso (o de su padre). Cruza con ind_posventa_encuesta.contact_id. |
| `prioridad_id` | int | sí |  |  | ID interno del valor de customlist_sp_prioridad_relev (custrecord_sp_relev_prioridad). Cruza con ind_posventa_prioridad.id. |
| `prioridad` | text | sí |  |  | Nombre del nivel de prioridad tal como está en NetSuite. |
| `asignado_id` | int | sí |  |  | supportcase.assigned del caso del relevamiento. |
| `asignado_a` | text | sí |  |  | Nombre del asignado del caso. |
| `area_caso` | text | sí |  |  | Instalaciones / Ampliaciones según el asignado del caso; otro asignado: su nombre. |
| `cliente_id` | bigint | sí |  |  | ID interno del cliente: el del caso o, sin caso, custrecord_sp_relev_cliente del relevamiento. |
| `cliente_origen` | text | sí |  |  | De dónde salió el cliente: caso / relevamiento. |

- Índice `ind_posventa_relev_fecha` (btree): fecha_creacion
- Índice `ind_posventa_relev_cliente` (btree): cliente_id
- Índice `ind_posventa_relev_ghl` (btree): id_cliente_ghl

**Acceso (RLS):** Lee: `indicadores-posventa` (ver). Escribe: `indicadores-posventa` (editar) (ALL).

#### `ind_posventa_encuesta`

PK: `contact_id` · ~191 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `contact_id` | text | no |  | PK |  |
| `contacto` | text | sí |  |  |  |
| `estado` | text | sí |  |  |  |
| `fecha` | date | sí |  |  |  |
| `calificacion` | text | sí |  |  |  |
| `expectativa` | text | sí |  |  |  |
| `comentarios` | text | sí |  |  |  |
| `corrida_id` | uuid | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `cliente_ns_id` | bigint | sí |  |  | Id interno del cliente de NetSuite con custentity_ghl_contact_id = contact_id. |
| `cliente_ns` | text | sí |  |  | Número de cliente de NetSuite (entityid, ej. C18456). |
| `cliente_ns_nombre` | text | sí |  |  |  |
| `cliente_ns_cant` | int | no | `0` |  | Cantidad de clientes de NetSuite con ese ID de GHL (más de 1 = duplicado). |
| `caso_ns_id` | bigint | sí |  |  | Caso de instalación (supportcase) de la encuesta: el más reciente del cliente asignado al Jefe de Instalaciones - Alarmas Nuevas. |
| `caso_ns` | text | sí |  |  | Número del caso (CAS_xxxxx). |
| `caso_ns_fecha` | date | sí |  |  |  |
| `caso_ns_cant` | int | no | `0` |  | Cantidad de casos de instalación del cliente. |
| `casos_ns` | jsonb | no | `'[]'::jsonb` |  | Casos de instalación del cliente en orden de búsqueda de la acción posventa: [{id, numero, fecha}]. |

**Acceso (RLS):** Lee: `indicadores-posventa` (ver). Escribe: `indicadores-posventa` (editar) (ALL).

#### `ind_posventa_prioridad`

Niveles de prioridad de los relevamientos posventa: rango (1 = más alta) y color para el Detalle de relevamientos.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | int | no |  | PK |  |
| `nombre` | text | no |  |  |  |
| `rango` | int | no |  |  |  |
| `color` | text | no | `'#9AA0A6'::text` |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: `indicadores-posventa` (ver). Escribe: `indicadores-posventa` (editar) (ALL).

## 6. Informe MKT (`informe_mkt_*`) y artículos/transacciones de NetSuite (`ns_*`)

Datos acumulados día por día para el **Informe MKT** (sección `informes-mkt`).

- `informe_mkt_ghl_*` guardan el objeto crudo de GHL (`crudo` jsonb); `informe_mkt_ns_*` guardan una fila de la búsqueda de NetSuite (`fila` jsonb, con las mismas columnas que el Excel). Las columnas sueltas son solo las que se usan para filtrar o cruzar.
- `informe_mkt_dia_cargado` registra hasta qué hora está cargado cada día, para no volver a traerlo.
- `ns_*` es un espejo de artículos (con familia y precios) y la **capa común de transacciones**: presupuestos y OV de NetSuite con sus líneas (`ns_transaccion`, `ns_transaccion_linea`), cargados una sola vez y leídos por todos los módulos. Las vistas `v_cli_compra` (Segmentación), `v_ind_caso_ov` / `v_ind_caso_ov_linea` (Indicadores) y `v_mkt_presupuesto` (Informe MKT y `fn_cli_sin_compra`) se apoyan en ella. También la usan la composición de ventas (`fn_mkt_composicion_ventas`) y las comisiones.
- `ns_patron_categoria` tiene los patrones de nombre que clasifican cada artículo (`categoria_producto`, `subcategoria_producto`, `es_mano_obra`, `es_elemento` en `ns_articulo`); un trigger reclasifica el catálogo cuando cambian.
- **Escribe la capa común:** servicio `servicios/datos-comunes-api` (sección `datos-comunes`), desde los botones Traer cambios / Recargar período de Actualizables y antes de cada corrida de `informe-mkt-api` e `indicadores-api`. Cada carga queda en `ns_sincronizacion` (`tipo` = `transacciones`).
- **Escribe:** servicio `servicios/informe-mkt-api`, desde el botón Actualizar, la tarea programada de Coolify o el botón Auditar de la consola de integración (`origen`). También hace upsert en `contacto` y `oportunidad` (módulo 8).
- **Leen:** `pages/informes-mkt/actualizable.html`, la auditoría de `integracion-ghl-ns` y `fn_cli_sin_compra`.

```mermaid
erDiagram
    informe_mkt_corrida ||--o{ informe_mkt_dia_cargado : "corrida_id"
    informe_mkt_corrida ||--o{ informe_mkt_ghl_cita : "corrida_id"
    informe_mkt_corrida ||--o{ informe_mkt_ns_cliente : "corrida_id"
    informe_mkt_corrida ||--o{ informe_mkt_ns_oportunidad : "corrida_id"
    informe_mkt_ghl_contacto ||..o{ informe_mkt_ghl_oportunidad : "id = contact_id (lógica)"
    informe_mkt_ghl_contacto ||..o{ informe_mkt_ghl_cita : "id = contact_id (lógica)"
    ns_sincronizacion ||--o{ ns_articulo : "sincronizacion_id"
    ns_sincronizacion ||--o{ ns_transaccion : "sincronizacion_id"
    ns_articulo ||--o{ ns_articulo_precio : "articulo_id"
    ns_articulo ||--o| ns_articulo_familia : "articulo_id"
    ns_familia_articulo ||--o{ ns_articulo_familia : "familia_id"
    ns_transaccion ||--o{ ns_transaccion_linea : "transaccion_id"
    ns_patron_categoria ||..o{ ns_articulo : "patron en nombre (lógica, trigger)"
    informe_mkt_ns_oportunidad ||..o{ ns_transaccion : "id_interno = oportunidad_id (lógica)"
```

### Tablas

#### `informe_mkt_corrida`

Corridas de actualizacion del Informe MKT disparadas desde la web (informe-mkt-api). La pagina muestra la ultima con estado ok.

PK: `id` · ~40 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `estado` | text | no | `'en_curso'::text` |  |  |
| `desde` | date | no |  |  |  |
| `hasta` | date | no |  |  |  |
| `paso` | text | sí |  |  |  |
| `mensaje` | text | sí |  |  |  |
| `datos_hasta` | timestamptz | sí |  |  | Hasta cuando estan actualizados los datos: el momento de la corrida si hasta = hoy, o el fin del dia "hasta" si el rango termina antes. |
| `stats` | jsonb | no | `'{}'::jsonb` |  |  |
| `panel_resumen_html` | text | sí |  |  |  |
| `contacts` | jsonb | sí |  |  | Arreglo CONTACTS que consume el renderizador del informe (mismo formato que el bloque contacts-data de los HTML mensuales). |
| `log` | text | sí |  |  |  |
| `iniciado_por` | uuid | sí | `uid()` |  |  |
| `iniciado_en` | timestamptz | no | `now()` |  |  |
| `finalizado_en` | timestamptz | sí |  |  |  |
| `origen` | text | no | `'manual'::text` |  | manual = boton Actualizar de Informes de MKT; automatica = tarea programada de Coolify (app.corrida_programada); auditoria = boton Auditar de Integracion NetSuite <-> GHL (corre con el usuario tecnico). |
| `solicitado_por` | text | sí |  |  | Email de quien pidio la actualizacion cuando corre con el usuario tecnico (origen auditoria). |
| `iniciado_por_nombre` | text | sí |  |  | Nombre de quien disparó la corrida (si vino de Auditoría, quien la pidió: solicitado_por). Lo completa trg_corrida_usuario; no se edita desde la web. |

- CHECK: `((estado = ANY (ARRAY['en_curso'::text, 'ok'::text, 'error'::text])))`
- CHECK: `((origen = ANY (ARRAY['manual'::text, 'automatica'::text, 'auditoria'::text])))`
- CHECK: `((desde <= hasta))`
- Índice `informe_mkt_corrida_una_en_curso` (btree): (true)) WHERE (estado = 'en_curso'::text
- Índice `informe_mkt_corrida_estado_fin` (btree): estado, finalizado_en DESC
- Trigger `trg_corrida_usuario` BEFORE INSERT OR UPDATE → `fn_corrida_usuario()`

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_dia_cargado`

PK: `dia` · ~243 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `dia` | date | no |  | PK |  |
| `cargado_hasta` | timestamptz | no |  |  |  |
| `corrida_id` | uuid | sí |  | FK → `informe_mkt_corrida.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `visitas_cargadas` | bool | no | `false` |  |  |

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_ghl_contacto`

PK: `id` · ~3.534 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `date_added` | timestamptz | sí |  |  |  |
| `crudo` | jsonb | no |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `ns_verificado_en` | timestamptz | sí |  |  |  |

- Índice `informe_mkt_ghl_contacto_alta_idx` (btree): date_added

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_ghl_oportunidad`

PK: `id` · ~2.354 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `contact_id` | text | sí |  |  |  |
| `crudo` | jsonb | no |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- Índice `informe_mkt_ghl_oportunidad_contacto_idx` (btree): contact_id

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_ghl_cita`

PK: `id` · ~450 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | text | no |  | PK |  |
| `contact_id` | text | sí |  |  |  |
| `inicio` | timestamptz | no |  |  |  |
| `estado` | text | sí |  |  |  |
| `crudo` | jsonb | no |  |  |  |
| `corrida_id` | uuid | sí |  | FK → `informe_mkt_corrida.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- Índice `informe_mkt_ghl_cita_inicio_idx` (btree): inicio
- Índice `informe_mkt_ghl_cita_contacto_idx` (btree): contact_id

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_conversacion`

PK: `contact_id` · ~117 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `contact_id` | text | no |  | PK |  |
| `campos` | jsonb | no |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_ns_cliente`

PK: `id_interno` · ~768 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id_interno` | bigint | no |  | PK |  |
| `id_cliente_crm` | text | sí |  |  |  |
| `fecha_creacion` | date | sí |  |  |  |
| `fila` | jsonb | no |  |  |  |
| `corrida_id` | uuid | sí |  | FK → `informe_mkt_corrida.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- Índice `informe_mkt_ns_cliente_crm_idx` (btree): id_cliente_crm
- Índice `informe_mkt_ns_cliente_fecha_idx` (btree): fecha_creacion

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `informe_mkt_ns_oportunidad`

PK: `id_interno` · ~691 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id_interno` | bigint | no |  | PK |  |
| `fecha_oportunidad` | date | no |  |  |  |
| `id_cliente_crm` | text | sí |  |  |  |
| `fila` | jsonb | no |  |  |  |
| `corrida_id` | uuid | sí |  | FK → `informe_mkt_corrida.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

- Índice `informe_mkt_ns_oportunidad_fecha_idx` (btree): fecha_oportunidad
- Índice `informe_mkt_ns_oportunidad_crm_idx` (btree): id_cliente_crm

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver) o `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_sincronizacion`

PK: `id` · ~31 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `tipo` | text | no | `'articulos'::text` |  |  |
| `desde` | date | sí |  |  |  |
| `hasta` | date | sí |  |  |  |
| `estado` | text | no | `'en_curso'::text` |  |  |
| `paso` | text | sí |  |  |  |
| `mensaje` | text | sí |  |  |  |
| `detalle` | jsonb | sí |  |  |  |
| `solicitado_por` | text | sí |  |  |  |
| `iniciada_en` | timestamptz | no | `now()` |  |  |
| `finalizada_en` | timestamptz | sí |  |  |  |

- CHECK: `((estado = ANY (ARRAY['en_curso'::text, 'ok'::text, 'error'::text])))`
- Índice `ns_sincronizacion_en_curso_idx` (btree): tipo) WHERE (estado = 'en_curso'::text
- Índice `ns_sincronizacion_iniciada_idx` (btree): iniciada_en DESC

**Acceso (RLS):** Lee: `datos-comunes` (ver) o `informes-mkt` (ver). Escribe: `datos-comunes` (editar) o `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_articulo`

PK: `id` · ~976 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no |  | PK |  |
| `codigo` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `tipo` | text | sí |  |  |  |
| `activo` | bool | sí |  |  |  |
| `es_comodato` | bool | sí |  |  |  |
| `habilitado_venta` | bool | sí |  |  |  |
| `clase` | text | sí |  |  |  |
| `equivalente_id` | bigint | sí |  |  |  |
| `precio_lista` | numeric | sí |  |  |  |
| `sincronizacion_id` | uuid | sí |  | FK → `ns_sincronizacion.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `categoria_producto` | text | sí |  |  | Categoría por nombre (ns_patron_categoria): Equipamiento, Servicios, Infraestructura... La calcula un trigger. |
| `subcategoria_producto` | text | sí |  |  | Subcategoría por nombre (ns_patron_categoria). La calcula un trigger. |
| `es_mano_obra` | bool | sí |  |  | true si el nombre empieza con MO. La calcula un trigger. |
| `es_elemento` | bool | sí |  |  | true si cuenta como elemento instalado: artículo real, no mano de obra, ni Servicios/Administrativo/Interno, ni cableado. La calcula un trigger. |

- Índice `ns_articulo_codigo_idx` (btree): codigo
- Trigger `ns_articulo_clasificar` BEFORE INSERT OR UPDATE OF nombre, tipo → `fn_ns_articulo_clasificar()`

**Acceso (RLS):** Lee: `datos-comunes` (ver) o `informes-mkt` (ver). Escribe: `datos-comunes` (editar) o `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_articulo_precio`

PK: `articulo_id`, `vigente_desde` · ~1.920 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `articulo_id` | bigint | no |  | PK; FK → `ns_articulo.id`, cascade |  |
| `vigente_desde` | date | no |  | PK |  |
| `precio` | numeric | sí |  |  |  |
| `sincronizacion_id` | uuid | sí |  | FK → `ns_sincronizacion.id`, set null |  |

**Acceso (RLS):** Lee: `datos-comunes` (ver) o `informes-mkt` (ver). Escribe: `datos-comunes` (editar) o `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_familia_articulo`

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | int | no | `nextval('ns_familia_articulo_id_seq'::regclass)` | PK |  |
| `nombre` | text | no |  |  |  |
| `prefijos` | text[] | no | `'{}'::text[]` |  |  |
| `orden` | int | no | `100` |  |  |
| `activa` | bool | no | `true` |  |  |

- UNIQUE: `UNIQUE (nombre)`
- Índice `ns_familia_articulo_nombre_key` (btree): nombre

**Acceso (RLS):** Lee: `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_articulo_familia`

PK: `articulo_id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `articulo_id` | bigint | no |  | PK; FK → `ns_articulo.id`, cascade |  |
| `familia_id` | int | no |  | FK → `ns_familia_articulo.id`, cascade |  |
| `actualizado_por` | text | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: `informes-mkt` (ver). Escribe: `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_patron_categoria`

Reglas para clasificar artículos por nombre (PatronesCategorias del Power BI). Gana la menor prioridad; a igual prioridad, el patrón primero en orden alfabético. Si se cambia, se reclasifica ns_articulo.

PK: `patron` · ~152 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `patron` | text | no |  | PK |  |
| `categoria` | text | no |  |  |  |
| `subcategoria` | text | no |  |  |  |
| `prioridad` | int | no |  |  |  |

- Trigger `ns_patron_categoria_reclasificar` AFTER INSERT OR DELETE OR UPDATE → `fn_ns_reclasificar_articulos()`

**Acceso (RLS):** Lee: `datos-comunes` (ver) o `informes-mkt` (ver). Escribe: `datos-comunes` (editar) o `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_transaccion`

PK: `id` · ~56.929 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no |  | PK |  |
| `tipo` | text | no |  |  |  |
| `numero` | text | sí |  |  |  |
| `fecha` | date | no |  |  |  |
| `estado` | text | sí |  |  |  |
| `tipo_ov` | text | sí |  |  |  |
| `comodato` | bool | sí |  |  |  |
| `oportunidad_id` | bigint | sí |  |  |  |
| `presupuesto_origen_id` | bigint | sí |  |  |  |
| `cliente_id` | bigint | sí |  |  | Entidad de la transacción en NetSuite (t.entity): el cliente o el establecimiento a cuyo nombre está. |
| `cliente` | text | sí |  |  |  |
| `id_cliente_crm` | text | sí |  |  |  |
| `representante` | text | sí |  |  |  |
| `total` | numeric | sí |  |  |  |
| `modificado_en` | timestamptz | sí |  |  |  |
| `sincronizacion_id` | uuid | sí |  | FK → `ns_sincronizacion.id`, set null |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `unidad_negocio` | text | sí |  |  | Unidad de negocio (clase de la línea principal), nombre completo. La carga datos-comunes-api. |
| `unidad_comercial` | text | sí |  |  | Unidad comercial: la de la transacción; si no tiene, la del presupuesto de origen; si no, la de la oportunidad. |
| `unidad_comercial_origen` | text | sí |  |  | De dónde salió unidad_comercial: ov, presupuesto u oportunidad. |
| `categoria` | text | sí |  |  | Categoría comercial (custbody_3k_categoria), con la misma regla que unidad_comercial. |
| `titulo` | text | sí |  |  | Título de la transacción en NetSuite. |
| `vigente` | bool | sí | `(NOT ((upper(COALESCE(estado, ''::text)) ~~ '%ANULAD%'::text) OR (upper(COALESCE(estado, ''::text)) ~~ '%CANCEL%'::text)))` |  | Calculada: false si el estado es anulada o cancelada. |
| `oportunidad` | text | sí |  |  | Nombre de la oportunidad de NetSuite (BUILTIN.DF de opportunity). La carga datos-comunes-api. |
| `cliente_codigo` | text | sí |  |  | Código de la entidad en NetSuite (entityid, ej. C01277). La carga datos-comunes-api. |

- CHECK: `((tipo = ANY (ARRAY['Estimate'::text, 'SalesOrd'::text, 'CustInvc'::text])))`
- CHECK: `((unidad_comercial_origen = ANY (ARRAY['ov'::text, 'presupuesto'::text, 'oportunidad'::text])))`
- Índice `ns_transaccion_modificado_idx` (btree): modificado_en
- Índice `ns_transaccion_cliente_idx` (btree): cliente_id
- Índice `ns_transaccion_cliente_compra_idx` (btree): cliente_id) WHERE (tipo = 'SalesOrd'::text
- Índice `ns_transaccion_estimate_crm_idx` (btree): id_cliente_crm, fecha) WHERE (tipo = 'Estimate'::text
- Índice `ns_transaccion_fecha_idx` (btree): tipo, fecha
- Índice `ns_transaccion_oportunidad_idx` (btree): oportunidad_id
- Índice `ns_transaccion_presupuesto_idx` (btree): presupuesto_origen_id
- Índice `ns_transaccion_crm_idx` (btree): id_cliente_crm

**Acceso (RLS):** Lee: `datos-comunes` (ver) o `informes-mkt` (ver). Escribe: `datos-comunes` (editar) o `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

#### `ns_transaccion_linea`

PK: `transaccion_id`, `linea_id` · ~271.742 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `transaccion_id` | bigint | no |  | PK; FK → `ns_transaccion.id`, cascade |  |
| `linea_id` | bigint | no |  | PK |  |
| `articulo_id` | bigint | sí |  |  |  |
| `articulo` | text | sí |  |  |  |
| `tipo_articulo` | text | sí |  |  |  |
| `categoria` | text | no |  |  |  |
| `cantidad` | numeric | sí |  |  |  |
| `precio` | numeric | sí |  |  |  |
| `importe` | numeric | sí |  |  |  |

- CHECK: `((categoria = ANY (ARRAY['Equipo'::text, 'Servicio'::text, 'Descuento'::text, 'ABO'::text])))`
- Índice `ns_transaccion_linea_articulo_idx` (btree): articulo_id
- Índice `ns_transaccion_linea_abo_idx` (btree): transaccion_id) WHERE (categoria = 'ABO'::text

**Acceso (RLS):** Lee: `datos-comunes` (ver) o `informes-mkt` (ver). Escribe: `datos-comunes` (editar) o `informes-mkt` (editar) (UPDATE/DELETE/INSERT).

## 7. Comisiones por vendedor (`comision_*`)

Configuración y liquidaciones mensuales de comisiones (sección `comisiones`).

- **Configuración:** vendedores (`id` = ID de empleado en NetSuite), unidades de comisión que agrupan abonos, y el porcentaje del fondo de cada unidad que recibe cada vendedor. Se edita desde `pages/comisiones.html`.
- **Liquidación:** una foto por mes (`comision_liquidacion`, único por `mes`), con su detalle por vendedor y por línea de OV. Se guarda de forma atómica con `fn_comision_guardar_liquidacion`; para regenerarla se borra y se vuelve a crear. El modelo vigente es `fondo`.
- **Calcula:** `servicios/informe-mkt-api` (`app/comisiones.py`), consultando NetSuite en vivo.

```mermaid
erDiagram
    comision_unidad ||--o{ comision_abono : "unidad_id"
    comision_unidad ||--o{ comision_porcentaje : "unidad_id"
    comision_vendedor ||--o{ comision_porcentaje : "vendedor_id"
    comision_liquidacion ||--o{ comision_liquidacion_vendedor : "liquidacion_id"
    comision_liquidacion ||--o{ comision_liquidacion_linea : "liquidacion_id"
    comision_vendedor ||..o{ comision_liquidacion_vendedor : "vendedor_id (lógica)"
```

### Tablas

#### `comision_vendedor`

Representantes de ventas para comisiones. id = ID interno del empleado en NetSuite.

PK: `id` · ~15 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no |  | PK |  |
| `nombre` | text | no |  |  |  |
| `nombre_netsuite` | text | sí |  |  | Nombre tal como aparece en NetSuite (Representante de Ventas). informe-mkt-api lo usa para unificar ese texto con el nombre que se muestra. |
| `activo` | bool | no | `true` |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_por` | text | sí |  |  |  |
| `ghl_user_id` | text | sí |  |  | ID del usuario de GHL del vendedor (assignedTo / assignedUserId). Lo usan fn_cli_sin_compra e informe-mkt-api. Se carga desde Comisiones → Vendedores. |

- CHECK: `((btrim(nombre) <> ''::text))`
- Índice `comision_vendedor_ghl_user_id_key` (btree): ghl_user_id) WHERE (ghl_user_id IS NOT NULL

**Acceso (RLS):** Lee: `comisiones` (ver) o `informes-mkt` (ver). Escribe: `comisiones` (editar) (UPDATE/DELETE/INSERT).

#### `comision_unidad`

Unidad de comisión: agrupa abonos. Por vendedor y por mes comisionan las ventas (OV con algún abono de la unidad) desde la N-ésima; se paga el promedio de la base por venta.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `nombre` | text | no |  |  |  |
| `incluido_desde` | int | no | `1` |  |  |
| `descripcion` | text | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_por` | text | sí |  |  |  |
| `comisiona` | bool | no | `true` |  | false = la unidad queda cargada pero sus abonos no suman a la base comisionable ni comisionan. |

- CHECK: `((incluido_desde >= 1))`
- Índice `comision_unidad_nombre_uidx` (btree): lower(nombre)

**Acceso (RLS):** Lee: `comisiones` (ver) o `informes-mkt` (ver). Escribe: `comisiones` (editar) (UPDATE/DELETE/INSERT).

#### `comision_abono`

Abonos de NetSuite para el cálculo de comisiones. codigo = ABO-xx (o el nombre del artículo si no tiene código).

PK: `codigo` · ~47 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `codigo` | text | no |  | PK |  |
| `nombre` | text | no |  |  |  |
| `nombre_mostrar` | text | sí |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_por` | text | sí |  |  |  |
| `unidad_id` | uuid | sí |  | FK → `comision_unidad.id`, set null | Unidad de comisión del abono. Sin unidad = no incluido (no suma). |

- Índice `comision_abono_unidad_idx` (btree): unidad_id

**Acceso (RLS):** Lee: `comisiones` (ver) o `informes-mkt` (ver). Escribe: `comisiones` (editar) (UPDATE/DELETE/INSERT).

#### `comision_porcentaje`

Porcentaje del fondo comisionable de cada unidad de comisión que recibe cada vendedor (comision_vendedor).

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `unidad_id` | uuid | no |  | FK → `comision_unidad.id`, cascade |  |
| `porcentaje` | numeric(6,3) | no |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_por` | text | sí |  |  |  |
| `vendedor_id` | bigint | no |  | FK → `comision_vendedor.id`, cascade |  |

- CHECK: `(((porcentaje > (0)::numeric) AND (porcentaje <= (100)::numeric)))`
- Índice `comision_porcentaje_unidad_vendedor_uidx` (btree): unidad_id, vendedor_id

**Acceso (RLS):** Lee: `comisiones` (ver) o `informes-mkt` (ver). Escribe: `comisiones` (editar) (UPDATE/DELETE/INSERT).

#### `comision_liquidacion`

Liquidación mensual de comisiones (foto). Una por mes; para regenerarla se elimina.

PK: `id`

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `mes` | date | no |  |  |  |
| `desde` | date | no |  |  |  |
| `hasta` | date | no |  |  |  |
| `generada_en` | timestamptz | no | `now()` |  |  |
| `generada_por` | text | sí |  |  |  |
| `config` | jsonb | no |  |  |  |
| `totales` | jsonb | no |  |  |  |
| `sin_ov` | jsonb | no | `'[]'::jsonb` |  |  |
| `avisos` | jsonb | no | `'[]'::jsonb` |  |  |
| `unidades` | jsonb | no | `'[]'::jsonb` |  |  |
| `modelo` | text | no | `'vendedor'::text` |  |  |
| `fondos` | jsonb | no | `'[]'::jsonb` |  |  |
| `porcentajes` | jsonb | no | `'[]'::jsonb` |  |  |
| `oportunidades` | jsonb | no | `'[]'::jsonb` |  | Oportunidades ganadas del mes con su situación (fondo / conov / sinov), OV, base y aporte al fondo. |

- CHECK: `((EXTRACT(day FROM mes) = (1)::numeric))`
- UNIQUE: `UNIQUE (mes)`
- Índice `comision_liquidacion_mes_key` (btree): mes

**Acceso (RLS):** Lee: `comisiones` (ver). Escribe: `comisiones` (editar) (DELETE/INSERT).

#### `comision_liquidacion_vendedor`

PK: `id` · ~0 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no |  | PK |  |
| `liquidacion_id` | uuid | no |  | FK → `comision_liquidacion.id`, cascade |  |
| `vendedor` | text | no |  |  |  |
| `ganadas` | int | no | `0` |  |  |
| `ovs` | int | no | `0` |  |  |
| `ovs_comisionables` | int | no | `0` |  |  |
| `base_comisionable` | numeric(14,2) | no | `0` |  |  |
| `comision` | numeric(14,2) | no | `0` |  |  |
| `por_unidad` | jsonb | no | `'[]'::jsonb` |  | Modelo fondo: [{unidad, comisiona, ventas, base, aporte, porcentaje, comision}]. |
| `aporte` | numeric(14,2) | no | `0` |  |  |
| `vendedor_id` | bigint | sí |  |  |  |

- UNIQUE: `UNIQUE (liquidacion_id, vendedor)`
- Índice `comision_liquidacion_vendedor_liquidacion_id_vendedor_key` (btree): liquidacion_id, vendedor
- Índice `comision_liquidacion_vendedor_liq_idx` (btree): liquidacion_id
- Índice `comision_liquidacion_vendedor_vid_idx` (btree): vendedor_id

**Acceso (RLS):** Lee: `comisiones` (ver). Escribe: `comisiones` (editar) (DELETE/INSERT).

#### `comision_liquidacion_linea`

PK: `id` · ~103 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no |  | PK |  |
| `liquidacion_id` | uuid | no |  | FK → `comision_liquidacion.id`, cascade |  |
| `vendedor` | text | no |  |  |  |
| `ov_id` | bigint | no |  |  |  |
| `ov_numero` | text | sí |  |  |  |
| `fecha_ov` | date | sí |  |  |  |
| `modalidad` | text | sí |  |  |  |
| `oportunidad` | text | sí |  |  |  |
| `fecha_oportunidad` | date | sí |  |  |  |
| `cliente` | text | sí |  |  |  |
| `nro_cliente` | text | sí |  |  |  |
| `codigo` | text | no |  |  |  |
| `articulo` | text | sí |  |  |  |
| `cantidad` | numeric(12,2) | sí |  |  |  |
| `importe` | numeric(14,2) | sí |  |  |  |
| `incluido` | bool | no | `false` |  |  |
| `unidad` | text | sí |  |  |  |
| `factor` | numeric(9,6) | sí |  |  |  |
| `aporte` | numeric(14,2) | no | `0` |  |  |
| `vendedor_id` | bigint | sí |  |  |  |

- Índice `comision_liquidacion_linea_liq_idx` (btree): liquidacion_id

**Acceso (RLS):** Lee: `comisiones` (ver). Escribe: `comisiones` (editar) (DELETE/INSERT).

## 8. Integración NetSuite ↔ GHL

Espejo de clientes potenciales y oportunidades que comparten NetSuite y GoHighLevel (sección `integracion-ghl-ns`). La clave de enlace es `ghl_contact_id` (= `custentity_ghl_contact_id` en NetSuite). `origen_ultimo_cambio` indica qué sistema escribió último; la consola solo deja editar los registros `local`.

- **Escriben:** `servicios/informe-mkt-api` (upsert de `contacto` y `oportunidad` en cada corrida) y los servicios de la integración (`integration_events`, `integracion_estado`), que no están en este repositorio.
- **Leen:** `pages/integracion-ghl-ns.html` (pestañas consola, En vivo, Auditoría), `v_cli_cliente`, informes de MKT, indicadores.

```mermaid
erDiagram
    contacto ||--o{ oportunidad : "contacto_id"
    contacto }o..o| cli_cliente : "ghl_contact_id (lógica)"
    contacto ||..o| informe_mkt_ghl_contacto : "ghl_contact_id = id (lógica)"
```

### Tablas

#### `contacto`

Mirror del Cliente Potencial de NetSuite / Contacto de GHL para la sección Integración NetSuite ↔ GHL. Clave de enlace: ghl_contact_id (mismo valor que custentity_ghl_contact_id en NetSuite).

PK: `id` · ~4.115 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `ghl_contact_id` | text | no |  |  |  |
| `ns_customer_id` | text | sí |  |  |  |
| `nombre` | text | sí |  |  |  |
| `apellido` | text | sí |  |  |  |
| `email` | text | sí |  |  |  |
| `telefono` | text | sí |  |  |  |
| `codigo_area` | text | sí |  |  |  |
| `direccion_calle` | text | sí |  |  |  |
| `direccion_numero` | text | sí |  |  |  |
| `direccion_piso` | text | sí |  |  |  |
| `provincia` | text | sí |  |  |  |
| `localidad` | text | sí |  |  |  |
| `cp` | text | sí |  |  |  |
| `interesado_en` | text | sí |  |  |  |
| `forma_contacto` | text | sí |  |  |  |
| `origen_lead` | text | sí |  |  |  |
| `origen_detalle` | jsonb | no | `'{}'::jsonb` |  | Reservado para una etapa futura (campaña, conversación inicial). Vacío por ahora. |
| `fecha_creacion_ghl` | timestamptz | sí |  |  |  |
| `fecha_creacion_ns` | timestamptz | sí |  |  |  |
| `fecha_actualizacion_ghl` | timestamptz | sí |  |  |  |
| `fecha_actualizacion_ns` | timestamptz | sí |  |  |  |
| `sync_estado` | text | no | `'pendiente'::text` |  | Confirmación de estado de la carga piloto hacia GHL. "pendiente" hasta que exista el endpoint de sincronización. |
| `sync_mensaje` | text | sí |  |  |  |
| `sync_actualizado_en` | timestamptz | sí |  |  |  |
| `creado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `vendedor_asignado` | text | sí |  |  | assignedTo del contacto en GHL. Pedido por Informe MKT (18/09/2026) para la columna "Vendedor" y su filtro. |
| `tags` | jsonb | no | `'[]'::jsonb` |  | tags del contacto en GHL (array). Pedido por Informe MKT (18/09/2026) para inferir el canal de origen cuando "Origen del Cliente" está vacío. |
| `origen_ultimo_cambio` | text | no | `'local'::text` |  | Sistema que escribió el registro por última vez: ghl \| netsuite \| local (sitio interno). La consola sólo permite editar/borrar los "local". |

- CHECK: `((origen_ultimo_cambio = ANY (ARRAY['ghl'::text, 'netsuite'::text, 'local'::text])))`
- CHECK: `((sync_estado = ANY (ARRAY['pendiente'::text, 'sincronizado'::text, 'error'::text])))`
- UNIQUE: `UNIQUE (ghl_contact_id)`
- Índice `contacto_ghl_contact_id_key` (btree): ghl_contact_id
- Índice `contacto_fecha_creacion_ghl_idx` (btree): fecha_creacion_ghl DESC NULLS LAST
- Trigger `trg_touch_contacto` BEFORE UPDATE → `fn_touch_contacto()`

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver). Escribe: `integracion-ghl-ns` (editar) (ALL).

#### `oportunidad`

Mirror de la Oportunidad de NetSuite / GHL para la sección Integración NetSuite ↔ GHL. Un contacto (contacto_id) puede tener varias.

PK: `id` · ~2.354 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |  |
| `contacto_id` | uuid | no |  | FK → `contacto.id`, cascade |  |
| `ns_opportunity_id` | text | sí |  |  |  |
| `ghl_opportunity_id` | text | sí |  |  |  |
| `titulo` | text | sí |  |  |  |
| `unidad_comercial` | text | sí |  |  |  |
| `class_ns` | int | sí |  |  |  |
| `estado` | text | no | `'open'::text` |  |  |
| `monto` | numeric | sí |  |  |  |
| `pipeline_stage_id` | text | sí |  |  |  |
| `estimate_id` | text | sí |  |  |  |
| `tipo_proyecto` | int | sí |  |  |  |
| `fecha_creacion_ns` | timestamptz | sí |  |  |  |
| `fecha_creacion_ghl` | timestamptz | sí |  |  |  |
| `fecha_actualizacion_ns` | timestamptz | sí |  |  |  |
| `fecha_actualizacion_ghl` | timestamptz | sí |  |  |  |
| `fecha_cierre` | timestamptz | sí |  |  | Fecha real del cierre (won/lost). Hoy no se registra en ningún lado del circuito NetSuite-GHL existente — ver Plan de Migración v1.1. |
| `sync_estado` | text | no | `'pendiente'::text` |  |  |
| `sync_mensaje` | text | sí |  |  |  |
| `sync_actualizado_en` | timestamptz | sí |  |  |  |
| `creado_en` | timestamptz | no | `now()` |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |
| `origen_ultimo_cambio` | text | no | `'local'::text` |  | Sistema que escribió el registro por última vez: ghl \| netsuite \| local (sitio interno). La consola sólo permite editar/borrar los "local". |

- CHECK: `((estado = ANY (ARRAY['open'::text, 'won'::text, 'lost'::text, 'abandoned'::text])))`
- CHECK: `((origen_ultimo_cambio = ANY (ARRAY['ghl'::text, 'netsuite'::text, 'local'::text])))`
- CHECK: `((sync_estado = ANY (ARRAY['pendiente'::text, 'sincronizado'::text, 'error'::text])))`
- UNIQUE: `UNIQUE (ghl_opportunity_id)`
- Índice `oportunidad_ghl_opportunity_id_key` (btree): ghl_opportunity_id
- Índice `oportunidad_fecha_creacion_ghl_idx` (btree): fecha_creacion_ghl DESC NULLS LAST
- Índice `oportunidad_contacto_id_idx` (btree): contacto_id
- Trigger `trg_touch_oportunidad` BEFORE UPDATE → `fn_touch_oportunidad()`

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver). Escribe: `integracion-ghl-ns` (editar) (ALL).

#### `integracion_estado`

Estado de la integracion NetSuite <-> GHL (clave/valor). netsuite_refresh_token = vencimiento del refresh token de la Etapa 1.

PK: `clave` · ~1 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `clave` | text | no |  | PK |  |
| `valor` | jsonb | no |  |  |  |
| `actualizado_en` | timestamptz | no | `now()` |  |  |

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver). Escribe: `integracion-ghl-ns` (editar) (ALL).

#### `integration_events`

Un evento por llamada recibida por los servicios de la integracion NetSuite <-> GHL. Solo insercion. Lo lee la pestaña En vivo.

PK: `id` · ~367 filas

| Columna | Tipo | Nulo | Default | Clave | Descripción |
|---|---|---|---|---|---|
| `id` | bigint | no | `nextval('integration_events_id_seq'::regclass)` | PK |  |
| `recibido_en` | timestamptz | no | `now()` |  |  |
| `etapa` | text | no |  |  |  |
| `origen` | text | no |  |  |  |
| `referencia_id` | text | sí |  |  |  |
| `resultado` | text | no |  |  |  |
| `detalle` | text | sí |  |  |  |
| `payload` | jsonb | sí |  |  |  |
| `respuesta` | jsonb | sí |  |  |  |
| `duracion_ms` | int | sí |  |  |  |

- CHECK: `((etapa = ANY (ARRAY['lead'::text, 'oportunidad'::text, 'presupuesto'::text, 'sistema'::text])))`
- CHECK: `((origen = ANY (ARRAY['ghl'::text, 'netsuite'::text, 'local'::text, 'servicio'::text])))`
- Índice `integration_events_recibido_idx` (btree): recibido_en DESC
- Índice `integration_events_ref_idx` (btree): etapa, referencia_id
- Índice `integration_events_resultado_idx` (btree): resultado

**Acceso (RLS):** Lee: `integracion-ghl-ns` (ver). Escribe: `integracion-ghl-ns` (editar) (INSERT).

## 9. Vistas

#### `comision_liquidacion_por_vendedor`

Una fila por liquidación (modelo fondo) y vendedor. Ej.: select vendedor_id, vendedor, sum(comision) from comision_liquidacion_por_vendedor where mes >= '2026-01-01' group by 1, 2;

Para consultas históricas de comisiones por vendedor.

Columnas: `mes` (date), `liquidacion_id` (uuid), `vendedor_id` (bigint), `vendedor` (text), `ganadas` (int), `ovs` (int), `ovs_comisionables` (int), `base_comisionable` (numeric(14,2)), `aporte` (numeric(14,2)), `comision` (numeric(14,2))

```sql
SELECT l.mes,
    l.id AS liquidacion_id,
    v.vendedor_id,
    COALESCE(cv.nombre, v.vendedor) AS vendedor,
    v.ganadas,
    v.ovs,
    v.ovs_comisionables,
    v.base_comisionable,
    v.aporte,
    v.comision
   FROM comision_liquidacion_vendedor v
     JOIN comision_liquidacion l ON l.id = v.liquidacion_id
     LEFT JOIN comision_vendedor cv ON cv.id = v.vendedor_id
  WHERE l.modelo = 'fondo'::text;
```

#### `ns_articulo_clasificado`

Artículos con su familia (asignada a mano en `ns_articulo_familia` o por prefijo de código en `ns_familia_articulo`) y precio de referencia (propio o del equivalente). La usa `fn_mkt_composicion_ventas`.

Columnas: `id` (bigint), `codigo` (text), `nombre` (text), `tipo` (text), `activo` (bool), `es_comodato` (bool), `habilitado_venta` (bool), `clase` (text), `equivalente_id` (bigint), `precio_lista` (numeric), `sincronizacion_id` (uuid), `actualizado_en` (timestamptz), `codigo_base` (text), `familia_id` (int), `familia` (text), `familia_origen` (text), `precio_referencia` (numeric), `precio_origen` (text)

```sql
SELECT a.id,
    a.codigo,
    a.nombre,
    a.tipo,
    a.activo,
    a.es_comodato,
    a.habilitado_venta,
    a.clase,
    a.equivalente_id,
    a.precio_lista,
    a.sincronizacion_id,
    a.actualizado_en,
    regexp_replace(COALESCE(a.codigo, ''::text), '^CC-'::text, ''::text) AS codigo_base,
    COALESCE(fm.id, fp.id) AS familia_id,
    COALESCE(fm.nombre, fp.nombre) AS familia,
        CASE
            WHEN fm.id IS NOT NULL THEN 'manual'::text
            WHEN fp.id IS NOT NULL THEN 'prefijo'::text
            ELSE NULL::text
        END AS familia_origen,
    COALESCE(a.precio_lista, e.precio_lista) AS precio_referencia,
        CASE
            WHEN a.precio_lista IS NOT NULL THEN 'propio'::text
            WHEN e.precio_lista IS NOT NULL THEN 'equivalente'::text
            ELSE NULL::text
        END AS precio_origen
   FROM ns_articulo a
     LEFT JOIN ns_articulo e ON e.id = a.equivalente_id
     LEFT JOIN ns_articulo_familia af ON af.articulo_id = a.id
     LEFT JOIN ns_familia_articulo fm ON fm.id = af.familia_id
     LEFT JOIN LATERAL ( SELECT f.id,
            f.nombre
           FROM ns_familia_articulo f,
            LATERAL unnest(f.prefijos) p(p)
          WHERE f.activa AND regexp_replace(COALESCE(a.codigo, ''::text), '^CC-'::text, ''::text) ~~ (p.p || '%'::text)
          ORDER BY (length(p.p)) DESC
         LIMIT 1) fp ON true;
```

#### `v_cli_cliente`

Clientes con establecimientos activos/inactivos, compras de instalaciones nuevas (v_cli_compra: OV de productos de Alarmas : Nuevas y Comodato desde 2022, de la capa común) y contacto de la integración GHL (contacto.id).

Lectura principal de Segmentación de clientes.

Columnas: `ns_id` (bigint), `entity_id` (text), `nombre` (text), `es_persona` (bool), `ghl_contact_id` (text), `telefono` (text), `telefono_movil` (text), `email` (text), `direccion` (text), `localidad` (text), `provincia` (text), `cp` (text), `fecha_creacion` (date), `estado_ns` (text), `inactivo` (bool), `datos` (jsonb), `vigente` (bool), `corrida_id` (uuid), `actualizado_en` (timestamptz), `telefono_car` (text), `celular` (text), `celular_car` (text), `telefono2` (text), `telefono2_car` (text), `establecimientos` (bigint), `establecimientos_activos` (bigint), `establecimientos_inactivos` (bigint), `cuentas` (text), `estados` (text), `compras` (bigint), `compras_comodato` (bigint), `ultima_compra` (date), `ultima_unidad_negocio` (text), `ultima_unidad_comercial` (text), `ultima_es_comodato` (bool), `monto_total` (numeric), `contacto_id` (uuid)

```sql
WITH compras AS (
         SELECT cp.cliente_ns_id,
            count(*) AS compras,
            count(*) FILTER (WHERE cp.es_comodato) AS compras_comodato,
            max(cp.fecha) AS ultima_compra,
            sum(cp.total) AS monto_total
           FROM v_cli_compra cp
          GROUP BY cp.cliente_ns_id
        ), ultima AS (
         SELECT DISTINCT ON (cp.cliente_ns_id) cp.cliente_ns_id,
            cp.unidad_negocio,
            cp.unidad_comercial,
            cp.es_comodato
           FROM v_cli_compra cp
          ORDER BY cp.cliente_ns_id, cp.fecha DESC, cp.ov_id DESC
        )
 SELECT c.ns_id,
    c.entity_id,
    c.nombre,
    c.es_persona,
    c.ghl_contact_id,
    c.telefono,
    c.telefono_movil,
    c.email,
    c.direccion,
    c.localidad,
    c.provincia,
    c.cp,
    c.fecha_creacion,
    c.estado_ns,
    c.inactivo,
    c.datos,
    c.vigente,
    c.corrida_id,
    c.actualizado_en,
    c.telefono_car,
    c.celular,
    c.celular_car,
    c.telefono2,
    c.telefono2_car,
    COALESCE(e.establecimientos, 0::bigint) AS establecimientos,
    COALESCE(e.establecimientos_activos, 0::bigint) AS establecimientos_activos,
    COALESCE(e.establecimientos, 0::bigint) - COALESCE(e.establecimientos_activos, 0::bigint) AS establecimientos_inactivos,
    e.cuentas,
    e.estados,
    COALESCE(k.compras, 0::bigint) AS compras,
    COALESCE(k.compras_comodato, 0::bigint) AS compras_comodato,
    k.ultima_compra,
    u.unidad_negocio AS ultima_unidad_negocio,
    u.unidad_comercial AS ultima_unidad_comercial,
    u.es_comodato AS ultima_es_comodato,
    k.monto_total,
    ct.id AS contacto_id
   FROM cli_cliente c
     LEFT JOIN LATERAL ( SELECT count(*) AS establecimientos,
            count(*) FILTER (WHERE es.activo) AS establecimientos_activos,
            string_agg(DISTINCT es.nro_cuenta, ', '::text) AS cuentas,
            string_agg(DISTINCT es.estado_servicio, ', '::text) AS estados
           FROM cli_establecimiento es
          WHERE es.cliente_ns_id = c.ns_id AND es.vigente) e ON true
     LEFT JOIN compras k ON k.cliente_ns_id = c.ns_id
     LEFT JOIN ultima u ON u.cliente_ns_id = c.ns_id
     LEFT JOIN contacto ct ON ct.ghl_contact_id = c.ghl_contact_id;
```

#### `v_cli_compra`

Compras de la Segmentación de Clientes (OV de productos de Alarmas : Nuevas y Comodato, vigentes, desde 2022), leídas de ns_transaccion. Reemplaza a cli_compra (alcance nuevas). Filtra por ver en clientes-segmentacion.

Compras de clientes para Segmentación: OV de productos vigentes de Alarmas Nuevas o Comodato, desde la capa común. Exige `clientes-segmentacion` ver.

Columnas: `ov_id` (bigint), `alcance` (text), `numero` (text), `fecha` (date), `cliente_ns_id` (bigint), `entidad_ns_id` (bigint), `establecimiento_ns_id` (bigint), `unidad_negocio` (text), `unidad_comercial` (text), `unidad_comercial_origen` (text), `es_comodato` (bool), `total` (numeric), `estado` (text), `oportunidad_id` (bigint), `presupuesto_id` (bigint), `vigente` (bool), `actualizado_en` (timestamptz)

```sql
SELECT t.id AS ov_id,
    'nuevas'::text AS alcance,
    t.numero,
    t.fecha,
    COALESCE(e.cliente_ns_id, c.ns_id) AS cliente_ns_id,
    t.cliente_id AS entidad_ns_id,
    e.ns_id AS establecimiento_ns_id,
    t.unidad_negocio,
        CASE
            WHEN t.unidad_comercial_origen = 'ov'::text THEN t.unidad_comercial
            ELSE NULL::text
        END AS unidad_comercial,
        CASE
            WHEN t.unidad_comercial_origen = 'ov'::text THEN 'ov'::text
            ELSE NULL::text
        END AS unidad_comercial_origen,
    COALESCE(t.comodato, false) AS es_comodato,
    t.total,
    t.estado,
    t.oportunidad_id,
    t.presupuesto_origen_id AS presupuesto_id,
    true AS vigente,
    t.actualizado_en
   FROM ns_transaccion t
     LEFT JOIN cli_establecimiento e ON e.ns_id = t.cliente_id AND e.vigente
     LEFT JOIN cli_cliente c ON c.ns_id = t.cliente_id AND c.vigente
  WHERE t.tipo = 'SalesOrd'::text AND t.tipo_ov = 'Orden de Venta PRODUCTOS'::text AND (t.unidad_negocio = ANY (ARRAY['Alarmas : Nuevas'::text, 'Alarmas : Comodato'::text])) AND t.vigente AND (e.ns_id IS NOT NULL OR c.ns_id IS NOT NULL) AND ( SELECT fn_tiene_permiso('clientes-segmentacion'::text, 'ver'::text) AS fn_tiene_permiso);
```

#### `v_ind_caso_ov`

OV de productos de cada caso de Indicadores: relación de ind_caso_ov con los datos de la OV de la capa común (ns_transaccion). Reemplaza las columnas de datos de ind_caso_ov.

Relación caso–OV de Indicadores con los datos de la OV tomados de la capa común. Filtra con `fn_puede_tabla_indicadores`.

Columnas: `caso_id` (bigint), `ov_id` (bigint), `ov_numero` (text), `fecha_ov` (date), `estado_ov` (text), `oportunidad` (text), `monto` (numeric), `es_comodato` (bool), `unidad_comercial` (text), `presupuesto` (text), `alcance` (text), `corrida_id` (uuid), `actualizado_en` (timestamptz)

```sql
SELECT r.caso_id,
    r.ov_id,
    t.numero AS ov_numero,
    t.fecha AS fecha_ov,
    t.estado AS estado_ov,
    t.oportunidad,
    t.total AS monto,
    COALESCE(t.comodato, false) AS es_comodato,
    t.unidad_comercial,
    p.numero AS presupuesto,
    r.alcance,
    r.corrida_id,
    r.actualizado_en
   FROM ind_caso_ov r
     JOIN ns_transaccion t ON t.id = r.ov_id AND t.tipo = 'SalesOrd'::text
     LEFT JOIN ns_transaccion p ON p.id = t.presupuesto_origen_id
  WHERE ( SELECT fn_puede_tabla_indicadores('ind_caso_ov'::text, 'ver'::text) AS fn_puede_tabla_indicadores);
```

#### `v_ind_caso_ov_linea`

Líneas de las OV de cada caso de Indicadores: relación de ind_caso_ov con ns_transaccion_linea y la clasificación de ns_articulo. Reemplaza a ind_caso_ov_linea.

Líneas de las OV de los casos de Indicadores, con la clasificación del artículo (elementos, mano de obra). Filtra con `fn_puede_tabla_indicadores('ind_caso_ov', 'ver')`.

Columnas: `caso_id` (bigint), `ov_id` (bigint), `linea_id` (bigint), `item_id` (bigint), `articulo` (text), `item_tipo` (text), `cantidad` (numeric), `categoria` (text), `subcategoria` (text), `es_mo` (bool), `es_elemento` (bool), `alcance` (text), `corrida_id` (uuid), `actualizado_en` (timestamptz)

```sql
SELECT x.caso_id,
    x.ov_id,
    x.linea_id,
    x.item_id,
    x.articulo,
    x.item_tipo,
        CASE
            WHEN x.es_mo AND x.articulo ~~ '%1/2%'::text THEN x.cantidad / 2::numeric
            ELSE x.cantidad
        END AS cantidad,
    x.categoria,
    x.subcategoria,
    x.es_mo,
    COALESCE(x.articulo, ''::text) <> ''::text AND (COALESCE(x.item_tipo, ''::text) <> ALL (ARRAY['TaxItem'::text, 'Discount'::text, 'Subtotal'::text, 'Description'::text, 'Markup'::text, 'Payment'::text, 'Group'::text, 'EndGroup'::text])) AND NOT x.es_mo AND (x.categoria <> ALL (ARRAY['Servicios'::text, 'Administrativo'::text, 'Interno'::text])) AND x.subcategoria <> 'Cableado'::text AS es_elemento,
    x.alcance,
    x.corrida_id,
    x.actualizado_en
   FROM ( SELECT r.caso_id,
            r.ov_id,
            l.linea_id,
            l.articulo_id AS item_id,
            l.articulo,
            l.tipo_articulo AS item_tipo,
            l.cantidad,
            COALESCE(a.categoria_producto, ( SELECT f.categoria
                   FROM fn_ns_clasificar_nombre(l.articulo) f(categoria, subcategoria))) AS categoria,
            COALESCE(a.subcategoria_producto, ( SELECT f.subcategoria
                   FROM fn_ns_clasificar_nombre(l.articulo) f(categoria, subcategoria))) AS subcategoria,
            COALESCE(l.articulo ~~ 'MO%'::text, false) AS es_mo,
            r.alcance,
            r.corrida_id,
            r.actualizado_en
           FROM ind_caso_ov r
             JOIN ns_transaccion_linea l ON l.transaccion_id = r.ov_id
             LEFT JOIN ns_articulo a ON a.id = l.articulo_id) x
  WHERE ( SELECT fn_puede_tabla_indicadores('ind_caso_ov'::text, 'ver'::text) AS fn_puede_tabla_indicadores);
```

#### `v_mkt_presupuesto`

Presupuestos de la capa común (ns_transaccion) con las columnas de informe_mkt_ns_presupuesto, para el bloque de Visitas del Informe MKT. Filtra por ver en informes-mkt.

Presupuestos de la capa común con las columnas del Informe MKT (`fila` jsonb). La leen `informe-mkt-api` y `fn_cli_sin_compra`. Exige `informes-mkt` ver.

Columnas: `id_interno` (bigint), `fecha` (date), `id_cliente_crm` (text), `fila` (jsonb), `actualizado_en` (timestamptz)

```sql
SELECT t.id AS id_interno,
    t.fecha,
    t.id_cliente_crm,
    jsonb_build_object('ID interno', t.id, 'Fecha', to_char(t.fecha::timestamp with time zone, 'YYYY-MM-DD'::text), 'Presupuesto', t.numero, 'Representante de Ventas', t.representante, 'Estado', t.estado, 'Total', t.total, 'ID', t.cliente_codigo, 'Cliente', t.cliente, 'ID CLIENTE CRM', t.id_cliente_crm, 'Oportunidad', t.oportunidad, 'Comodato',
        CASE
            WHEN t.comodato THEN 'T'::text
            ELSE 'F'::text
        END, 'Tipo de establecimiento',
        CASE
            WHEN t.unidad_comercial_origen = 'presupuesto'::text THEN t.unidad_comercial
            ELSE NULL::text
        END) AS fila,
    t.actualizado_en
   FROM ns_transaccion t
  WHERE t.tipo = 'Estimate'::text AND ( SELECT fn_tiene_permiso('informes-mkt'::text, 'ver'::text) AS fn_tiene_permiso);
```

## 10. Funciones

Todas en `public`. Las marcadas *security definer* corren con permisos del dueño y hacen su propio control de acceso adentro.

### Permisos (usadas por las políticas RLS)

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_tiene_permiso(p_seccion_id text, p_nivel text)` | bool | true si el usuario logueado es superadmin activo o su área tiene `nivel` sobre la sección (`editar` cubre `ver`). Base de casi todo el RLS. *(security definer)* |
| `fn_es_superadmin()` | bool | true si el usuario logueado es superadmin y está activo. *(security definer)* |
| `fn_puede_tabla_indicadores(p_tabla text, p_nivel text)` | bool | true si el usuario puede `nivel` en alguna sección `indicadores-<area>` de las áreas que usan la tabla según `ind_tabla_area`. *(security definer)* |
| `fn_puede_ver_novedad(p_novedad_id uuid)` | bool | Superadmin, o novedad sin áreas destinatarias, o el área del usuario está entre las destinatarias. *(security definer)* |

### Home, secciones y pizarra (RPC desde el sitio)

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_mis_secciones_visibles()` | SETOF secciones | Mosaicos que el usuario puede ver (arma el home). *(security definer)* |
| `fn_mis_secciones_editables()` | SETOF secciones | Secciones tipo mosaico donde el usuario logueado puede editar contenido (fichas). Espejo de fn_mis_secciones_visibles() pero con nivel editar. *(security definer)* |
| `fn_mis_novedades()` | TABLE(id uuid, titulo text, cuerpo text, categoria text, autor_nombre text, publicado_en timestamptz, vigente_hasta timestamptz, leida bool) | Novedades vigentes visibles para el usuario, con estado de lectura. *(security definer)* |
| `fn_novedades_publicas()` | TABLE(id uuid, titulo text, cuerpo text, categoria text, autor_nombre text, publicado_en timestamptz) | Novedades de categoría `publica` vigentes; se muestran sin login. *(security definer)* |
| `fn_novedad_detalle(p_novedad_id uuid)` | TABLE(id uuid, titulo text, cuerpo text, categoria text, autor_nombre text, publicado_en timestamptz, vigente_hasta timestamptz, leida bool, areas_nombres text[]) | Detalle de una novedad con nombres de las áreas destinatarias. *(security definer)* |
| `fn_marcar_leida(p_novedad_id uuid)` | void | Inserta la lectura en `novedades_leidas` para el usuario logueado. *(security definer)* |
| `fn_admin_novedades()` | TABLE(id uuid, titulo text, cuerpo text, categoria_id text, categoria_nombre text, autor_nombre text, publicado_en timestamptz, vigente_hasta timestamptz, areas_ids text[]) | Todas las novedades (sin filtro de área) para el editor de la pizarra; exige `pizarra` editar. *(security definer)* |

### Administración

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_matriz_permisos()` | TABLE(area_id text, seccion_id text, nivel_acceso text) | Devuelve `permisos_area_seccion` completa; exige `permisos-area` ver. *(security definer)* |
| `fn_aplicar_matriz_permisos(p_altas jsonb, p_bajas jsonb)` | void | Aplica altas y bajas de permisos en una sola transacción; solo superadmin. Formato: arrays de `{area_id, seccion_id, nivel_acceso}`. *(security definer)* |
| `fn_admin_ultimos_ingresos()` | TABLE(id uuid, ultimo_ingreso timestamptz) | Último login de cada usuario (desde `auth.users`); solo superadmin. *(security definer)* |
| `fn_nombre_usuario(p_usuario uuid)` | text | "Nombre Apellido" (o email) de un usuario por id. *(security definer)* |
| `fn_nombre_usuario_email(p_email text)` | text | "Nombre Apellido" de un usuario por email. *(security definer)* |

### Informes (RPC con lógica de negocio)

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_cli_sin_compra(p_dias_previos integer)` | TABLE(contact_id text, grupo text, nombre text, telefono text, email text, localidad text, fecha_consulta timestamptz, calificacion text, comercio bool, etiquetas text[], visitas int, citas_no_concretadas int, primera_visita timestamptz, ultima_visita timestamptz, vendedor text, calendario text, presupuestos int, ultimo_presupuesto date, total_ultimo_presupuesto numeric, oportunidades int, estado_oportunidad text, cliente_ns_id bigint, cliente_entity_id text, detalle jsonb) | Contactos de GHL sin oportunidad de NetSuite ganada: con visita concretada (cualquier calificacion) o que consultaron calificados sin visita. Permiso: ver en clientes-segmentacion. *(security definer)* |
| `fn_cli_sin_compra_cobertura()` | TABLE(contactos_desde date, contactos_hasta date, visitas_desde date, visitas_hasta date, actualizado_en timestamptz) | Dias cargados por el Informe MKT: contactos (todos los dias cargados) y visitas (dias con visitas_cargadas). Permiso: ver en clientes-segmentacion. *(security definer)* |
| `fn_mkt_composicion_ventas(p_desde date, p_hasta date, p_dias_nuevo integer)` | TABLE(oportunidad_id bigint, oportunidad text, fecha date, mes text, cliente text, nro_cliente text, vendedor text, unidad_negocio text, tipo_establecimiento text, tipo_origen text, modalidad text, alta_cliente date, cliente_nuevo bool, fuente text, transacciones text, abonos int[], equipos_cantidad numeric, equipos_lista numeric, equipos_real numeric, servicios_lista numeric, servicios_real numeric, descuentos numeric, lineas_sin_precio int, familias jsonb, lineas jsonb) | Composición de las oportunidades ganadas del período (equipos, servicios, abonos, descuentos, familias de artículos), con `ns_transaccion*` y `ns_articulo_clasificado`. Exige `informes-mkt` ver. *(security definer)* |
| `fn_comision_guardar_liquidacion(p jsonb)` | uuid | Guarda una liquidación completa (cabecera, vendedores, líneas) desde un jsonb; falla si ya existe la del mes. Exige `comisiones` editar. |

### Capa común y clasificación de artículos

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_ns_clasificar_nombre(p_nombre text, OUT categoria text, OUT subcategoria text)` | record | Categoría y subcategoría de un artículo según su nombre: primer patrón de `ns_patron_categoria` contenido en el nombre (mayúsculas, sin tildes), por prioridad. Mismo criterio que usaba Indicadores. |

### Registro de migraciones

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_registrar_migracion(p_archivo text, p_descripcion text)` | void | Registra (o vuelve a registrar) una migración en schema_migraciones. Se llama al final de cada migración, desde el SQL Editor. *(security definer)* |

### Funciones de trigger

| Función | Devuelve | Descripción |
|---|---|---|
| `fn_ns_articulo_clasificar()` | trigger | Trigger de `ns_articulo`: completa la clasificación del artículo al insertarlo o cambiarle el nombre o tipo. *(security definer)* |
| `fn_ns_reclasificar_articulos()` | trigger | Trigger de `ns_patron_categoria`: reclasifica todo el catálogo cuando cambian los patrones. *(security definer)* |
| `fn_alta_perfil_nuevo()` | trigger | Trigger en `auth.users`: crea el perfil con nombre, apellido y foto de Google. *(security definer)* |
| `fn_corrida_usuario()` | trigger | Trigger de `cli_corrida` e `informe_mkt_corrida`: completa `iniciado_por` / `iniciado_por_nombre` al insertar y los protege en updates. *(security definer)* |
| `fn_ind_corrida_usuario()` | trigger | Igual que el anterior, para `ind_corrida`. *(security definer)* |
| `fn_touch_contacto()` | trigger | Actualiza `actualizado_en`. |
| `fn_touch_ficha_version()` | trigger | Actualiza `actualizado_en`. |
| `fn_touch_oportunidad()` | trigger | Actualiza `actualizado_en`. |

## 11. Observaciones del relevamiento

- **`ind_posventa_caso`** aparece en migraciones viejas (21 y 26) pero ya no existe en la base.
- **Relaciones sin FK:** varias tablas se cruzan por IDs de NetSuite o GHL sin FK declarada (marcadas con línea punteada en los diagramas). Es intencional: las cargas pueden traer registros cuyo padre todavía no está.
- **Tablas sin comentario en la base:** `novedades`, `comision_liquidacion_linea`, `comision_liquidacion_vendedor`, `ind_posventa_encuesta`, `ind_posventa_relevamiento`, `informe_mkt_*` (salvo `informe_mkt_corrida`) y `ns_*`. Conviene agregarles `COMMENT ON TABLE` en una próxima migración.
- **Storage:** bucket `bykom-exports`, con los archivos de ByKom subidos desde Clientes activos → Contactos (registrados en `cnt_carga`).

## 12. Cómo actualizar este documento

1. Correr `supabase/relevamiento_estructura.sql` en el SQL Editor de Supabase Studio (sin límite de filas).
2. Exportar el resultado como CSV.
3. Regenerar este archivo: `python supabase/generar_doc_base.py <archivo.csv> supabase/BASE_DE_DATOS.md`. Las columnas, claves, RLS y funciones salen automáticamente. Si se agregó una tabla o función nueva, el script avisa y hay que sumarla a su módulo (y a su descripción) dentro del script.
