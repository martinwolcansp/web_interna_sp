import csv, json, re, sys

csv.field_size_limit(10**9)
SRC = sys.argv[1]
OUT = sys.argv[2]
rows = list(csv.DictReader(open(SRC, encoding="utf-8")))

tablas, vistas, funciones, meta = {}, {}, {}, {}
for r in rows:
    d = json.loads(r["detalle"])
    n = r["nombre"]
    if r["tipo"] == "tabla":
        tablas[n.split(".", 1)[1]] = d
    elif r["tipo"].startswith("vista"):
        vistas[n.split(".", 1)[1]] = d
    elif r["tipo"] == "funcion":
        funciones[n.split(".", 1)[1]] = d
    elif r["tipo"] == "meta":
        meta = d

TIPOS = {
    "timestamp with time zone": "timestamptz",
    "timestamp without time zone": "timestamp",
    "character varying": "varchar",
    "boolean": "bool",
    "integer": "int",
}


def tipo(t):
    for k, v in TIPOS.items():
        t = t.replace(k, v)
    return t


def esc(s):
    return (s or "").replace("|", "\\|").replace("\n", " ").strip()


def fk_map(d):
    m = {}
    for k in d.get("restricciones") or []:
        if k["tipo"] == "FK":
            g = re.match(r"FOREIGN KEY \(([^)]*)\) REFERENCES ([\w.]+)\(([^)]*)\)(.*)", k["definicion"])
            if g:
                cols = [c.strip() for c in g.group(1).split(",")]
                ref = g.group(2)
                if ref == "users":
                    ref = "auth.users"
                accion = ""
                if "CASCADE" in g.group(4):
                    accion = ", cascade"
                elif "SET NULL" in g.group(4):
                    accion = ", set null"
                for c in cols:
                    m[c] = f"FK → `{ref}.{g.group(3).strip()}`{accion}"
    return m


def pk_cols(d):
    for k in d.get("restricciones") or []:
        if k["tipo"] == "PK":
            return [c.strip() for c in re.search(r"\(([^)]*)\)", k["definicion"]).group(1).split(",")]
    return []


def resumen_rls(d):
    pols = d.get("politicas_rls") or []
    if not d.get("rls_activa"):
        return "RLS desactivada."
    if not pols:
        return "RLS activa sin políticas (solo accesible con service role)."

    def quien(expr):
        if not expr:
            return None
        partes = []
        for s, lvl in re.findall(r"fn_tiene_permiso\('([^']+)'::text, '(\w+)'", expr):
            partes.append(f"`{s}` ({lvl})")
        for s in re.findall(r"fn_tiene_permiso\(\('([^']+)'::text \|\| (\w+)\)", expr):
            partes.append(f"`{s[0]}<{s[1]}>`")
        for s, lvl in re.findall(r"fn_puede_tabla_indicadores\('([^']+)'::text, '(\w+)'", expr):
            partes.append(f"áreas de `ind_tabla_area` ({lvl})")
        if "fn_puede_ver_novedad" in expr:
            partes.append("`fn_puede_ver_novedad` (filtro por área)")
        if "fn_es_superadmin" in expr or "es_superadmin AND perfiles.activo" in expr:
            partes.append("superadmin")
        for lvl in re.findall(r"fn_tiene_permiso\((?:f\.)?seccion_id, '(\w+)'", expr):
            partes.append(f"la sección dueña de la ficha (`fichas.seccion_id`) ({lvl})")
        if re.search(r"(?<![\w.])(autor_id|usuario_id|id) = uid\(\)", expr):
            partes.append("el propio usuario")
        if not partes and "role() = 'authenticated'" in expr:
            partes.append("cualquier usuario logueado")
        return " o ".join(dict.fromkeys(partes)) or esc(expr)[:120]

    lectura, lectura_all, escritura = [], [], {}
    for p in pols:
        q = quien(p["using"] or p["with_check"])
        if p["comando"] == "SELECT":
            lectura.append(q)
        else:
            escritura.setdefault(q, []).append(p["comando"])
            if p["comando"] == "ALL":
                lectura_all.append(q)
    out = []
    if not lectura:
        lectura = lectura_all
    if lectura:
        out.append("Lee: " + " o ".join(dict.fromkeys(lectura)))
    if escritura:
        out.append("Escribe: " + "; ".join(f"{k} ({'/'.join(v)})" for k, v in escritura.items()))
    return ". ".join(out) + "."


def tabla_md(nombre, d, extra=None):
    L = [f"#### `{nombre}`", ""]
    if d.get("comentario"):
        L.append(d["comentario"].strip())
        L.append("")
    meta_l = []
    pk = pk_cols(d)
    if pk:
        meta_l.append("PK: " + ", ".join(f"`{c}`" for c in pk))
    if d.get("filas_estimadas") is not None:
        meta_l.append(f"~{d['filas_estimadas']:,} filas".replace(",", "."))
    if meta_l:
        L.append(" · ".join(meta_l))
        L.append("")
    if extra:
        L.append(extra)
        L.append("")
    fks = fk_map(d)
    L.append("| Columna | Tipo | Nulo | Default | Clave | Descripción |")
    L.append("|---|---|---|---|---|---|")
    for c in d["columnas"] or []:
        clave = []
        if c["nombre"] in pk:
            clave.append("PK")
        if c["nombre"] in fks:
            clave.append(fks[c["nombre"]])
        L.append(
            f"| `{c['nombre']}` | {tipo(c['tipo'])} | {'sí' if c['admite_nulo'] else 'no'} | "
            f"{('`' + esc(c['default']) + '`') if c['default'] else ''} | {'; '.join(clave)} | {esc(c['comentario'])} |"
        )
    L.append("")
    otras = []
    for k in d.get("restricciones") or []:
        if k["tipo"] in ("CHECK", "UNIQUE"):
            otras.append(f"- {k['tipo']}: `{k['definicion'].replace('CHECK ', '')}`")
    for i in d.get("indices") or []:
        if " UNIQUE " in i or True:
            m = re.search(r"INDEX (\S+) ON \S+ USING (\w+) \((.*)\)", i)
            if m:
                otras.append(f"- Índice `{m.group(1)}` ({m.group(2)}): {m.group(3)}")
    for t in d.get("triggers") or []:
        m = re.search(r"TRIGGER (\S+) (BEFORE|AFTER) (.*?) ON .* EXECUTE FUNCTION (\S+)", t)
        if m:
            otras.append(f"- Trigger `{m.group(1)}` {m.group(2)} {m.group(3)} → `{m.group(4)}`")
    if otras:
        L.extend(otras)
        L.append("")
    L.append("**Acceso (RLS):** " + resumen_rls(d))
    L.append("")
    return "\n".join(L)


# ---------------------------------------------------------------- módulos
MODULOS = [
    {
        "titulo": "1. Base de la intranet: usuarios, áreas, secciones y permisos",
        "tablas": ["perfiles", "areas", "secciones", "permisos_area_seccion", "schema_migraciones"],
        "intro": """Núcleo de autenticación y permisos. El login es con Google Workspace (Supabase Auth). Al crearse un usuario en `auth.users`, la función `fn_alta_perfil_nuevo` (trigger sobre `auth.users`, fuera del esquema relevado) crea su fila en `perfiles` con `activo = false`; un superadmin le asigna área y lo activa.

Los permisos se otorgan **por área y por sección**: un usuario ve o edita una sección si su área tiene la fila correspondiente en `permisos_area_seccion` (`editar` implica `ver`). Todo pasa por `fn_tiene_permiso(seccion, nivel)`, que usan casi todas las políticas RLS.

- **Escriben:** `pages/admin.html` / `panel-admin.html` (perfiles), `pages/permisos-area.html` vía `fn_aplicar_matriz_permisos` (superadmin). `areas` y `secciones` se cargan por seed/migración.
- **Leen:** todo el sitio (`js/auth.js`, `page-guard.js`, `home.js`).""",
        "mermaid": """erDiagram
    AUTH_USERS ||--|| perfiles : "id"
    areas ||--o{ perfiles : "area_id"
    areas ||--o{ areas : "parent_id"
    areas ||--o{ permisos_area_seccion : "area_id"
    secciones ||--o{ permisos_area_seccion : "seccion_id"
""",
    },
    {
        "titulo": "2. Pizarra institucional (novedades)",
        "tablas": ["novedades", "categorias_novedades", "novedades_areas", "novedades_leidas"],
        "intro": """Publicaciones del home. Una novedad sin filas en `novedades_areas` es para todas las áreas; con filas, solo para esas áreas. Las de categoría `publica` se muestran sin login (`fn_novedades_publicas`).

- **Escribe:** `pages/pizarra-editor.html` (permiso `pizarra` editar).
- **Leen:** `index.html` / `js/home.js` (`fn_mis_novedades`, `fn_novedades_publicas`), `pages/novedad.html` (`fn_novedad_detalle`, `fn_marcar_leida`).""",
        "mermaid": """erDiagram
    categorias_novedades ||--o{ novedades : "categoria_id"
    perfiles ||--o{ novedades : "autor_id"
    novedades ||--o{ novedades_areas : "novedad_id"
    areas ||--o{ novedades_areas : "area_id"
    novedades ||--o{ novedades_leidas : "novedad_id"
    perfiles ||--o{ novedades_leidas : "usuario_id"
""",
    },
    {
        "titulo": "3. Fichas de producto (CMS)",
        "tablas": ["fichas", "ficha_versiones"],
        "intro": """Contenido de las fichas de Mapa de Servicios y de la ficha Eje 3 de Sector Comunicaciones. Cada ficha tiene N versiones; cada versión guarda las 7 pestañas del renderer como jsonb (`general`, `equipamiento`, `precios`, `proceso`, `faq`, `competencia`, `areas`). El permiso se hereda de `fichas.seccion_id`.

- **Escribe:** `pages/fichas-editor.html` (`js/fichas-editor.js`).
- **Leen:** `js/fichas-data-loader.js` + `js/ficha-renderer.js` (mapa de servicios, sector comunicaciones).""",
        "mermaid": """erDiagram
    secciones ||--o{ fichas : "seccion_id"
    fichas ||--o{ ficha_versiones : "ficha_id"
""",
    },
    {
        "titulo": "4. Clientes activos (`cli_*`) y contactos ByKom (`cnt_*`)",
        "tablas": ["cli_corrida", "cli_cliente", "cli_establecimiento", "cli_baja",
                   "cnt_carga", "cnt_bykom_cuenta", "cnt_bykom_contacto", "cnt_evento", "cnt_propuesta"],
        "intro": """Foto de la cartera de clientes de NetSuite, para el mosaico **Clientes activos** (secciones `clientes-segmentacion`, `clientes-bajas`, `clientes-contactos`).

- `cli_cliente` es la tabla maestra (cliente principal de NetSuite, `ns_id` = ID interno). Sus establecimientos (subclientes, uno por cuenta ByKom) van en `cli_establecimiento`; sus compras (OV de productos desde 2022) se leen de la capa común con la vista `v_cli_compra`; las bajas mensuales en `cli_baja`.
- `cnt_*` guarda los exports de ByKom (cuentas y contactos) que se suben desde la página de Contactos; el archivo original queda en el bucket de Storage `bykom-exports`. `cnt_propuesta` es el resultado del cruce ByKom ↔ NetSuite: qué teléfono habría que cargar en cada cliente/establecimiento.
- **Nada se borra:** lo que deja de venir queda con `vigente = false`.
- **Escribe:** servicio `servicios/clientes-api` (Python), disparado desde los botones de cada informe. Cada ejecución queda en `cli_corrida`.
- **Leen:** `pages/clientes-activos/*.html` (directo a las tablas, a `v_cli_cliente` y a `fn_cli_sin_compra`).""",
        "mermaid": """erDiagram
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
""",
    },
    {
        "titulo": "5. Indicadores por Área (`ind_*`)",
        "tablas": ["ind_corrida", "ind_tabla_area", "ind_caso_instalacion", "ind_caso_ov",
                   "ind_equivalencia_tipo_proyecto", "ind_servicio_tecnico_caso",
                   "ind_posventa_relevamiento", "ind_posventa_encuesta", "ind_posventa_prioridad"],
        "intro": """Datos de NetSuite (y encuestas de GHL) para los tableros de Posventa, Instalaciones, Ampliaciones, Comunicaciones y Servicio Técnico. Reemplazan los Power BI anteriores.

- Las tablas **comunes** (`ind_caso_instalacion`, `ind_caso_ov`, `ind_equivalencia_tipo_proyecto`) las usan varias áreas; la lista está en `ind_tabla_area` y de ahí sale el permiso (`fn_puede_tabla_indicadores`). La columna `alcance` indica qué área trajo cada fila, y cada área solo reescribe su alcance.
- `corrida_id` apunta a `ind_corrida`, pero **sin FK declarada**.
- **Escribe:** servicio `servicios/indicadores-api` (un módulo por área en `app/areas/`), manual o programado (`origen`).
- **Leen:** `pages/indicadores-area/*.html`.""",
        "mermaid": """erDiagram
    ind_corrida ||..o{ ind_caso_instalacion : "corrida_id (lógica)"
    ind_caso_instalacion ||..o{ ind_caso_ov : "caso_id (lógica)"
    ind_caso_ov }o..|| ns_transaccion : "ov_id = id (lógica; vistas v_ind_caso_ov y v_ind_caso_ov_linea)"
    ind_equivalencia_tipo_proyecto ||..o{ ind_caso_instalacion : "tipo_proyecto (lógica)"
    ind_posventa_prioridad ||..o{ ind_posventa_relevamiento : "prioridad_id (lógica)"
    ind_posventa_relevamiento }o..o| ind_posventa_encuesta : "id_cliente_ghl = contact_id (lógica)"
    ind_caso_instalacion ||..o{ ind_posventa_relevamiento : "caso_id (lógica)"
""",
    },
    {
        "titulo": "6. Informe MKT (`informe_mkt_*`) y artículos/transacciones de NetSuite (`ns_*`)",
        "tablas": ["informe_mkt_corrida", "informe_mkt_dia_cargado", "informe_mkt_ghl_contacto", "informe_mkt_ghl_oportunidad",
                   "informe_mkt_ghl_cita", "informe_mkt_conversacion", "informe_mkt_ns_cliente", "informe_mkt_ns_oportunidad",
                   "ns_sincronizacion", "ns_articulo", "ns_articulo_precio",
                   "ns_familia_articulo", "ns_articulo_familia", "ns_patron_categoria", "ns_transaccion", "ns_transaccion_linea"],
        "intro": """Datos acumulados día por día para el **Informe MKT** (sección `informes-mkt`).

- `informe_mkt_ghl_*` guardan el objeto crudo de GHL (`crudo` jsonb); `informe_mkt_ns_*` guardan una fila de la búsqueda de NetSuite (`fila` jsonb, con las mismas columnas que el Excel). Las columnas sueltas son solo las que se usan para filtrar o cruzar.
- `informe_mkt_dia_cargado` registra hasta qué hora está cargado cada día, para no volver a traerlo.
- `ns_*` es un espejo de artículos (con familia y precios) y la **capa común de transacciones**: presupuestos y OV de NetSuite con sus líneas (`ns_transaccion`, `ns_transaccion_linea`), cargados una sola vez y leídos por todos los módulos. Las vistas `v_cli_compra` (Segmentación), `v_ind_caso_ov` / `v_ind_caso_ov_linea` (Indicadores) y `v_mkt_presupuesto` (Informe MKT y `fn_cli_sin_compra`) se apoyan en ella. También la usan la composición de ventas (`fn_mkt_composicion_ventas`) y las comisiones.
- `ns_patron_categoria` tiene los patrones de nombre que clasifican cada artículo (`categoria_producto`, `subcategoria_producto`, `es_mano_obra`, `es_elemento` en `ns_articulo`); un trigger reclasifica el catálogo cuando cambian.
- **Escribe la capa común:** servicio `servicios/datos-comunes-api` (sección `datos-comunes`), desde los botones Traer cambios / Recargar período de Actualizables y antes de cada corrida de `informe-mkt-api` e `indicadores-api`. Cada carga queda en `ns_sincronizacion` (`tipo` = `transacciones`).
- **Escribe:** servicio `servicios/informe-mkt-api`, desde el botón Actualizar, la tarea programada de Coolify o el botón Auditar de la consola de integración (`origen`). También hace upsert en `contacto` y `oportunidad` (módulo 8).
- **Leen:** `pages/informes-mkt/actualizable.html`, la auditoría de `integracion-ghl-ns` y `fn_cli_sin_compra`.""",
        "mermaid": """erDiagram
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
""",
    },
    {
        "titulo": "7. Comisiones por vendedor (`comision_*`)",
        "tablas": ["comision_vendedor", "comision_unidad", "comision_abono", "comision_porcentaje",
                   "comision_liquidacion", "comision_liquidacion_vendedor", "comision_liquidacion_linea"],
        "intro": """Configuración y liquidaciones mensuales de comisiones (sección `comisiones`).

- **Configuración:** vendedores (`id` = ID de empleado en NetSuite), unidades de comisión que agrupan abonos, y el porcentaje del fondo de cada unidad que recibe cada vendedor. Se edita desde `pages/comisiones.html`.
- **Liquidación:** una foto por mes (`comision_liquidacion`, único por `mes`), con su detalle por vendedor y por línea de OV. Se guarda de forma atómica con `fn_comision_guardar_liquidacion`; para regenerarla se borra y se vuelve a crear. El modelo vigente es `fondo`.
- **Calcula:** `servicios/informe-mkt-api` (`app/comisiones.py`), consultando NetSuite en vivo.""",
        "mermaid": """erDiagram
    comision_unidad ||--o{ comision_abono : "unidad_id"
    comision_unidad ||--o{ comision_porcentaje : "unidad_id"
    comision_vendedor ||--o{ comision_porcentaje : "vendedor_id"
    comision_liquidacion ||--o{ comision_liquidacion_vendedor : "liquidacion_id"
    comision_liquidacion ||--o{ comision_liquidacion_linea : "liquidacion_id"
    comision_vendedor ||..o{ comision_liquidacion_vendedor : "vendedor_id (lógica)"
""",
    },
    {
        "titulo": "8. Integración NetSuite ↔ GHL",
        "tablas": ["contacto", "oportunidad", "integracion_estado", "integration_events"],
        "intro": """Espejo de clientes potenciales y oportunidades que comparten NetSuite y GoHighLevel (sección `integracion-ghl-ns`). La clave de enlace es `ghl_contact_id` (= `custentity_ghl_contact_id` en NetSuite). `origen_ultimo_cambio` indica qué sistema escribió último; la consola solo deja editar los registros `local`.

- **Escriben:** `servicios/informe-mkt-api` (upsert de `contacto` y `oportunidad` en cada corrida) y los servicios de la integración (`integration_events`, `integracion_estado`), que no están en este repositorio.
- **Leen:** `pages/integracion-ghl-ns.html` (pestañas consola, En vivo, Auditoría), `v_cli_cliente`, informes de MKT, indicadores.""",
        "mermaid": """erDiagram
    contacto ||--o{ oportunidad : "contacto_id"
    contacto }o..o| cli_cliente : "ghl_contact_id (lógica)"
    contacto ||..o| informe_mkt_ghl_contacto : "ghl_contact_id = id (lógica)"
""",
    },
]

usadas = {t for m in MODULOS for t in m["tablas"]}
faltan = set(tablas) - usadas
assert not faltan, faltan

# ---------------------------------------------------------------- funciones
FUNC_GRUPOS = [
    ("Permisos (usadas por las políticas RLS)", ["fn_tiene_permiso", "fn_es_superadmin", "fn_puede_tabla_indicadores", "fn_puede_ver_novedad"]),
    ("Home, secciones y pizarra (RPC desde el sitio)", ["fn_mis_secciones_visibles", "fn_mis_secciones_editables", "fn_mis_novedades",
                                                     "fn_novedades_publicas", "fn_novedad_detalle", "fn_marcar_leida", "fn_admin_novedades"]),
    ("Administración", ["fn_matriz_permisos", "fn_aplicar_matriz_permisos", "fn_admin_ultimos_ingresos", "fn_nombre_usuario", "fn_nombre_usuario_email"]),
    ("Informes (RPC con lógica de negocio)", ["fn_cli_sin_compra", "fn_cli_sin_compra_cobertura", "fn_mkt_composicion_ventas", "fn_comision_guardar_liquidacion"]),
    ("Capa común y clasificación de artículos", ["fn_ns_clasificar_nombre"]),
    ("Registro de migraciones", ["fn_registrar_migracion"]),
    ("Funciones de trigger", ["fn_ns_articulo_clasificar", "fn_ns_reclasificar_articulos", "fn_alta_perfil_nuevo", "fn_corrida_usuario", "fn_ind_corrida_usuario", "fn_touch_contacto", "fn_touch_ficha_version", "fn_touch_oportunidad"]),
]
DESC_F = {
    "fn_tiene_permiso": "true si el usuario logueado es superadmin activo o su área tiene `nivel` sobre la sección (`editar` cubre `ver`). Base de casi todo el RLS.",
    "fn_es_superadmin": "true si el usuario logueado es superadmin y está activo.",
    "fn_puede_tabla_indicadores": "true si el usuario puede `nivel` en alguna sección `indicadores-<area>` de las áreas que usan la tabla según `ind_tabla_area`.",
    "fn_puede_ver_novedad": "Superadmin, o novedad sin áreas destinatarias, o el área del usuario está entre las destinatarias.",
    "fn_mis_secciones_visibles": "Mosaicos que el usuario puede ver (arma el home).",
    "fn_mis_secciones_editables": "Mosaicos donde el usuario puede editar contenido (fichas).",
    "fn_mis_novedades": "Novedades vigentes visibles para el usuario, con estado de lectura.",
    "fn_novedades_publicas": "Novedades de categoría `publica` vigentes; se muestran sin login.",
    "fn_novedad_detalle": "Detalle de una novedad con nombres de las áreas destinatarias.",
    "fn_marcar_leida": "Inserta la lectura en `novedades_leidas` para el usuario logueado.",
    "fn_admin_novedades": "Todas las novedades (sin filtro de área) para el editor de la pizarra; exige `pizarra` editar.",
    "fn_matriz_permisos": "Devuelve `permisos_area_seccion` completa; exige `permisos-area` ver.",
    "fn_aplicar_matriz_permisos": "Aplica altas y bajas de permisos en una sola transacción; solo superadmin. Formato: arrays de `{area_id, seccion_id, nivel_acceso}`.",
    "fn_admin_ultimos_ingresos": "Último login de cada usuario (desde `auth.users`); solo superadmin.",
    "fn_nombre_usuario": "\"Nombre Apellido\" (o email) de un usuario por id.",
    "fn_nombre_usuario_email": "\"Nombre Apellido\" de un usuario por email.",
    "fn_cli_sin_compra": "Contactos de GHL sin oportunidad ganada en NetSuite: con visita concretada o que consultaron calificados sin visita. Cruza `informe_mkt_*`, `contacto`, `oportunidad` y `cli_*`. Exige `clientes-segmentacion` ver.",
    "fn_cli_sin_compra_cobertura": "Rango de días cargados por el Informe MKT (contactos y visitas), para mostrar la cobertura de `fn_cli_sin_compra`.",
    "fn_mkt_composicion_ventas": "Composición de las oportunidades ganadas del período (equipos, servicios, abonos, descuentos, familias de artículos), con `ns_transaccion*` y `ns_articulo_clasificado`. Exige `informes-mkt` ver.",
    "fn_comision_guardar_liquidacion": "Guarda una liquidación completa (cabecera, vendedores, líneas) desde un jsonb; falla si ya existe la del mes. Exige `comisiones` editar.",
    "fn_alta_perfil_nuevo": "Trigger en `auth.users`: crea el perfil con nombre, apellido y foto de Google.",
    "fn_corrida_usuario": "Trigger de `cli_corrida` e `informe_mkt_corrida`: completa `iniciado_por` / `iniciado_por_nombre` al insertar y los protege en updates.",
    "fn_ind_corrida_usuario": "Igual que el anterior, para `ind_corrida`.",
    "fn_ns_clasificar_nombre": "Categoría y subcategoría de un artículo según su nombre: primer patrón de `ns_patron_categoria` contenido en el nombre (mayúsculas, sin tildes), por prioridad. Mismo criterio que usaba Indicadores.",
    "fn_registrar_migracion": "Registra en `schema_migraciones` el archivo de migración aplicado (lo llama la última línea de cada migración).",
    "fn_ns_articulo_clasificar": "Trigger de `ns_articulo`: completa la clasificación del artículo al insertarlo o cambiarle el nombre o tipo.",
    "fn_ns_reclasificar_articulos": "Trigger de `ns_patron_categoria`: reclasifica todo el catálogo cuando cambian los patrones.",
    "fn_touch_contacto": "Actualiza `actualizado_en`.",
    "fn_touch_ficha_version": "Actualiza `actualizado_en`.",
    "fn_touch_oportunidad": "Actualiza `actualizado_en`.",
}

func_por_nombre = {k.split("(")[0]: (k, v) for k, v in funciones.items()}
assert set(func_por_nombre) == {f for _, fs in FUNC_GRUPOS for f in fs}, set(func_por_nombre) ^ {f for _, fs in FUNC_GRUPOS for f in fs}

DESC_V = {
    "v_cli_cliente": "Lectura principal de Segmentación de clientes.",
    "ns_articulo_clasificado": "Artículos con su familia (asignada a mano en `ns_articulo_familia` o por prefijo de código en `ns_familia_articulo`) y precio de referencia (propio o del equivalente). La usa `fn_mkt_composicion_ventas`.",
    "v_cli_compra": "Compras de clientes para Segmentación: OV de productos vigentes de Alarmas Nuevas o Comodato, desde la capa común. Exige `clientes-segmentacion` ver.",
    "v_ind_caso_ov": "Relación caso–OV de Indicadores con los datos de la OV tomados de la capa común. Filtra con `fn_puede_tabla_indicadores`.",
    "v_ind_caso_ov_linea": "Líneas de las OV de los casos de Indicadores, con la clasificación del artículo (elementos, mano de obra). Filtra con `fn_puede_tabla_indicadores('ind_caso_ov', 'ver')`.",
    "v_mkt_presupuesto": "Presupuestos de la capa común con las columnas del Informe MKT (`fila` jsonb). La leen `informe-mkt-api` y `fn_cli_sin_compra`. Exige `informes-mkt` ver.",
    "comision_liquidacion_por_vendedor": "Para consultas históricas de comisiones por vendedor.",
}

# ---------------------------------------------------------------- armado
fecha = meta.get("generado", "")[:10]
pg = re.match(r"(PostgreSQL [\d.]+)", meta.get("version_postgres", "")).group(1)
ext = ", ".join(e for e in meta.get("extensiones", []) if not e.startswith("plpgsql"))

doc = []
doc.append(f"""# Base de datos — Web Interna SP

Documentación de la estructura de la base de datos de la Web Interna de SP Seguridad Privada, generada desde la base en vivo el **{fecha}**.

## Para quien lea este documento (persona o Claude)

- La base es **Supabase self-hosted en Coolify** ({pg}). Todo está en el esquema `public`; los usuarios viven en `auth.users` (Supabase Auth, login con Google Workspace).
- Hay **{len(tablas)} tablas**, **{len(vistas)} vistas** y **{len(funciones)} funciones** propias. Extensiones: {ext}.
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
""")

for m in MODULOS:
    doc.append(f"- **{m['titulo']}:** " + ", ".join(f"`{t}`" for t in m["tablas"]))
doc.append("- **Vistas:** " + ", ".join(f"`{v}`" for v in vistas))
doc.append("")

for m in MODULOS:
    doc.append(f"## {m['titulo']}\n")
    doc.append(m["intro"] + "\n")
    doc.append("```mermaid\n" + m["mermaid"] + "```\n")
    doc.append("### Tablas\n")
    for t in m["tablas"]:
        doc.append(tabla_md(t, tablas[t]))

doc.append("## 9. Vistas\n")
for v, d in vistas.items():
    doc.append(f"#### `{v}`\n")
    if d.get("comentario"):
        doc.append(d["comentario"].strip() + "\n")
    if v in DESC_V:
        doc.append(DESC_V[v] + "\n")
    doc.append("Columnas: " + ", ".join(f"`{c['nombre']}` ({tipo(c['tipo'])})" for c in d["columnas"]) + "\n")
    doc.append("```sql\n" + d["definicion_vista"].strip() + "\n```\n")

doc.append("## 10. Funciones\n")
doc.append("Todas en `public`. Las marcadas *security definer* corren con permisos del dueño y hacen su propio control de acceso adentro.\n")
for g, fs in FUNC_GRUPOS:
    doc.append(f"### {g}\n")
    doc.append("| Función | Devuelve | Descripción |")
    doc.append("|---|---|---|")
    for f in fs:
        firma, d = func_por_nombre[f]
        sd = " *(security definer)*" if d["security_definer"] else ""
        desc = d.get("comentario") or DESC_F.get(f, "")
        doc.append(f"| `{firma}` | {esc(tipo(d['retorna']))} | {esc(desc)}{sd} |")
    doc.append("")

doc.append("""## 11. Observaciones del relevamiento

- **`ind_posventa_caso`** aparece en migraciones viejas (21 y 26) pero ya no existe en la base.
- **Relaciones sin FK:** varias tablas se cruzan por IDs de NetSuite o GHL sin FK declarada (marcadas con línea punteada en los diagramas). Es intencional: las cargas pueden traer registros cuyo padre todavía no está.
- **Tablas sin comentario en la base:** `novedades`, `comision_liquidacion_linea`, `comision_liquidacion_vendedor`, `ind_posventa_encuesta`, `ind_posventa_relevamiento`, `informe_mkt_*` (salvo `informe_mkt_corrida`) y `ns_*`. Conviene agregarles `COMMENT ON TABLE` en una próxima migración.
- **Storage:** bucket `bykom-exports`, con los archivos de ByKom subidos desde Clientes activos → Contactos (registrados en `cnt_carga`).

## 12. Cómo actualizar este documento

1. Correr `supabase/relevamiento_estructura.sql` en el SQL Editor de Supabase Studio (sin límite de filas).
2. Exportar el resultado como CSV.
3. Regenerar este archivo: `python supabase/generar_doc_base.py <archivo.csv> supabase/BASE_DE_DATOS.md`. Las columnas, claves, RLS y funciones salen automáticamente. Si se agregó una tabla o función nueva, el script avisa y hay que sumarla a su módulo (y a su descripción) dentro del script.
""")

open(OUT, "w", encoding="utf-8").write("\n".join(doc))
print("ok", len("\n".join(doc)))
