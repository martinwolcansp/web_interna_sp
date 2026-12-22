# Guía de configuración — Supabase self-hosted (Coolify) + login Google Workspace

Complementa `Propuesta_Proyecto_Auth_Roles_CMS.docx` (Fase 0 y Fase 1).

## 0. Desplegar el stack de Supabase en Coolify

Asume que Coolify ya está instalado y el servidor de destino ya está agregado ahí (*Servers*). Si no, primero hay que agregar el servidor en Coolify antes de este paso.

1. En Coolify: **Add New Project** → nombrarlo (ej. `web-interna-sp`).
2. Dentro del proyecto: **Add New Resource → Services** → buscar **"Supabase"** y elegirlo. Coolify arma todo el stack (Postgres, Auth/GoTrue, Kong, PostgREST, Realtime, Storage, Studio, Supavisor) a partir de un docker-compose ya armado — no hace falta escribirlo a mano.
3. **Antes de tocar "Deploy"**, dos cosas que después no se pueden cambiar sin migrar la base:
   - **Dominio de Kong** (el gateway de la API): dentro del stack, click en el servicio `supabase-kong` → *Settings → General → Domains* → asignarle el subdominio que va a usar el sitio (ej. `https://api.tu-dominio.com`). Esto genera la variable `SERVICE_URL_SUPABASEKONG` de la que dependen el resto de los servicios.
   - **Pooler Tenant ID**: en el stack → *Service Stack → Edit Compose File*, buscar el servicio `supabase-supavisor` y cambiar `POOLER_TENANT_ID` (viene con el valor default `dev_tenant`, predecible) por un string random, por ejemplo generado con `openssl rand -base64 16 | tr -d '=' | tr '+/' '-_'`.
4. En **Environment Variables** del stack, cargar como mínimo el SMTP para los mails de Auth (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_PORT`, `SMTP_ADMIN_EMAIL`, `SMTP_SENDER_NAME`) — Supabase Auth los necesita aunque el login principal termine siendo con Google.
5. Click **Deploy** y esperar a que los 8 servicios queden en verde/healthy: `supabase-db`, `supabase-kong`, `supabase-auth`, `supabase-rest`, `supabase-realtime`, `supabase-storage`, `supabase-studio`, `supabase-supavisor`.
6. Entrar a Supabase Studio en la URL de Kong que configuraste; Coolify genera un usuario/contraseña para el dashboard (quedan guardados como secretos del stack) — con eso entrás la primera vez.

Con el Studio ya accesible, seguí con los pasos 1 a 3 de esta guía (aplicar el SQL, login de Google, primer superadmin).

**Nota de seguridad, para cuando quieras endurecerlo (no bloquea nada de lo anterior):** habilitar SSL obligatorio en las conexiones directas a Postgres, restringir el firewall a los puertos que realmente uses (443, y 5432/6543 solo si necesitás conectar `psql` desde afuera), y evitar exponer el puerto de Postgres si no lo necesitás. Esto es hardening de infraestructura y podés hacerlo cuando quieras, no es requisito para empezar a probar.

## 1. Aplicar el esquema SQL

Orden de archivos (cada uno depende del anterior):

1. `schema.sql` — tablas, funciones, triggers y políticas RLS.
2. `seed_areas.sql` — las 42 áreas del organigrama (generadas desde `js/organigrama-data.js`).
3. `seed_secciones.sql` — los mosaicos actuales + la pizarra, con permisos de ejemplo.
4. `rpc_home.sql` — funciones que usa el home dinámico (`js/home.js`) para saber qué mosaicos mostrar y traer las novedades de la pizarra con su estado de lectura.
5. `fix_perfiles_rls.sql` — **solo si aplicaste `schema.sql` antes del 11 de agosto de 2026.** Corrige un bug real encontrado en producción: la política de `perfiles` se consultaba a sí misma y entraba en recursión infinita (error `42P17`). Ya está incorporado a `schema.sql` para instalaciones nuevas — si instalaste después de esa fecha, no hace falta correrlo aparte.
6. `migracion_2_perfil_extendido_pizarra_areas.sql` — **correr una sola vez sobre la base actual (12 de agosto de 2026 en adelante).** Agrega apellido/legajo/foto a `perfiles` (autocompletados desde Google en el próximo login; hace backfill de las cuentas que ya existen), y la tabla `novedades_areas` para poder dirigir una publicación de la pizarra a áreas puntuales en vez de a todo el mundo (Adenda 2 de la propuesta, puntos 12.1 y 12.3). **Importante:** para una base ya desplegada, correr este archivo — no volver a pegar `schema.sql` completo, porque la política vieja de lectura de `novedades` quedaría duplicada en vez de reemplazada. `schema.sql` ya incluye estos cambios, así que una instalación nueva desde cero no necesita este archivo aparte.
7. `migracion_3_categorias_novedades.sql` — **correr una sola vez sobre la base actual, después de la migración 2.** Crea el catálogo `categorias_novedades` (gestionable desde el editor de la pizarra, sólo superadmin), migra `novedades.categoria` de texto libre a `categoria_id` (FK a ese catálogo, con backfill de lo que ya estaba cargado), y corrige un bug real: `fn_mis_novedades` es `security definer` y no estaba aplicando el filtro de área agregado en la migración 2 — cualquiera veía todas las novedades sin importar a qué área estuvieran dirigidas. En instalaciones nuevas, `schema.sql` ya trae `categoria_id` y hay que correr `seed_categorias_novedades.sql` (después de `seed_secciones.sql`) para cargar el catálogo inicial; `rpc_home.sql` y `rpc_pizarra_editor.sql` ya están actualizados/creados con el fix y las funciones nuevas.
8. `rpc_pizarra_editor.sql` — función `fn_admin_novedades()` que usa `js/pizarra-editor.js` (el editor de la pizarra) para listar TODAS las publicaciones sin importar el filtro de área — a diferencia de `fn_mis_novedades` (para el home), acá quien administra necesita ver y poder editar/borrar todo lo publicado. Correr una sola vez, junto con la migración 3.
9. `migracion_4_fichas_producto.sql` — **correr una sola vez sobre la base actual (12 de agosto de 2026 en adelante).** Crea las tablas `fichas` y `ficha_versiones` (gestor de contenidos estandarizado para las fichas de producto de Mapa de Servicios y la ficha "Eje 3" de Sector Comunicaciones — comparten el mismo renderer, `js/fichas/ficha-renderer.js), con RLS gateada por `fn_tiene_permiso` sobre la sección dueña de cada ficha, y la función `fn_mis_secciones_editables()`. `schema.sql` ya incluye estos cambios para instalaciones nuevas, así que este archivo es sólo para la base ya desplegada.
10. `seed_fichas_producto.sql` — contenido real de las 5 fichas existentes (16 versiones en total), migrado con fidelidad desde `js/fichas/versiones/*.js` (evaluando los archivos, no transcribiéndolos a mano, con `scripts/extract_fichas.js` + `scripts/generate_fichas_seed.js` — correr `node scripts/extract_fichas.js && node scripts/generate_fichas_seed.js` desde la raíz del proyecto para regenerarlo si el contenido estático cambia antes de migrar la última versión al editor). Correr después de la migración 4. Es idempotente (`on conflict do update`), así que se puede re-correr.

Dos formas de correrlos:

- **Supabase Studio** (incluido en el template de Coolify): pestaña *SQL Editor* → pegar el contenido de cada archivo en orden → *Run*.
- **psql**, si tenés la connection string:
  ```
  psql "$DATABASE_URL" -f schema.sql
  psql "$DATABASE_URL" -f seed_areas.sql
  psql "$DATABASE_URL" -f seed_secciones.sql
  ```

Los tres se validaron corriéndolos contra un Postgres real antes de entregarlos — no deberían tirar errores.

**Importante:** los permisos que trae `seed_secciones.sql` son un ejemplo (Directorio y Mapa de Servicios abiertos a toda la empresa, pizarra editable por RRHH, Sector Comunicaciones visible para Ampliaciones). No están pensados para ir a producción tal cual — hay que revisarlos con cada responsable de área (Requisito previo #3 de la propuesta) y ajustar la tabla `permisos_area_seccion` antes de habilitar el acceso real.

## 1b. Migraciones nuevas y registro (desde el 22 de diciembre de 2026)

Las migraciones nuevas van como archivo en `supabase/`, nombrado con fecha y hora (`20261222_2000_descripcion.sql`). Se corren primero en la base de desarrollo y, en el pase, el mismo archivo en producción, en el orden del nombre.

Cada base registra qué migraciones se corrieron en la tabla `schema_migraciones` (migración `20261222_1900_registro_migraciones.sql`, la primera que hay que correr en cada ambiente). Por eso **cada migración nueva termina con**:

```sql
select public.fn_registrar_migracion('20261222_2000_descripcion.sql', 'Qué hace la migración');
```

Si la migración se vuelve a correr, el registro no se duplica: se actualiza `ultima_ejecucion` y suma uno a `ejecuciones`. Lo anterior al registro (este punto 1 completo) figura como una sola fila, `00000000_0000_linea_base`.

Antes de cada pase, correr esta consulta en desarrollo y en producción y comparar: lo que está en desarrollo y falta en producción es lo que hay que correr.

```sql
select archivo, aplicada_en, ejecuciones, descripcion
from public.schema_migraciones
order by archivo;
```

## 2. Login con Google Workspace

### 2.1 Google Cloud Console

1. Crear (o reutilizar) un proyecto en [Google Cloud Console](https://console.cloud.google.com/).
2. *APIs & Services → Credentials → Create Credentials → OAuth client ID*, tipo **Web application**.
3. En *Authorized redirect URIs* agregar:
   ```
   https://<tu-dominio-de-supabase>/auth/v1/callback
   ```
4. En *OAuth consent screen*, si la organización de Google Cloud coincide con el Workspace, se puede configurar como **Internal** — así solo cuentas `@spseguridad.com.ar` (o el dominio que corresponda) pueden autenticarse, sin depender de configuración adicional.
5. Guardar el **Client ID** y el **Client Secret**.

### 2.2 GoTrue (el servicio de Auth de Supabase, dentro de Coolify)

En las variables de entorno del servicio de Auth (GoTrue) del stack de Supabase en Coolify:

```
GOTRUE_EXTERNAL_GOOGLE_ENABLED=true
GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=<client id de Google>
GOTRUE_EXTERNAL_GOOGLE_SECRET=<client secret de Google>
GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=https://<tu-dominio-de-supabase>/auth/v1/callback
```

**Importante — a dónde vuelve el usuario después de loguearse.** Por default, `GOTRUE_SITE_URL` en el template de Coolify apunta a `${SERVICE_URL_SUPABASEKONG}` (o sea, a Supabase Studio), no al sitio. Si no se corrige, el login funciona pero termina mandando al usuario a Studio en vez de de vuelta al sitio. Dos variables a revisar en el mismo lugar:

```
GOTRUE_SITE_URL=<url-de-tu-sitio>
```
(reemplazar el valor por defecto por la URL real del sitio, no dejarlo apuntando a Kong/Studio).

Para permitir que el sitio reciba el redirect, no se edita `GOTRUE_URI_ALLOW_LIST` directamente — en el template de Coolify hay una variable separada pensada para esto:
```
ADDITIONAL_REDIRECT_URLS=<url-de-tu-sitio>/**
```
El `**` cubre todas las páginas del sitio, no solo el home.

**Después de cualquier cambio de variables, hace falta volver a hacer Deploy del recurso, no alcanza con reiniciar el contenedor** (`docker restart` no relee variables de entorno nuevas — solo revive el contenedor con la configuración vieja).

### 2.3 Por qué no hace falta restringir el dominio "a mano" en el código

Se podría pasar `hd: 'spseguridad.com.ar'` como parámetro al iniciar sesión desde el frontend, pero eso es solo cosmético (un usuario externo podría igual completar el login si Google se lo permite). La restricción real ya está resuelta por diseño en `schema.sql`: el trigger `on_auth_user_created` da de alta el perfil con `activo = false`, y todas las políticas RLS exigen `activo = true` para tener cualquier permiso. Es decir: cualquiera puede loguearse, pero nadie ve ni edita nada hasta que un superadmin lo activa y le asigna área — así que si en el paso 2.1 dejás el consent screen como *Internal*, ya alcanza.

### 2.4 Certificado HTTPS — limitación conocida, pendiente de resolver

Si el dominio de Kong quedó en un subdominio `sslip.io` (ver punto 0), Let's Encrypt necesita alcanzar el puerto 80 del servidor desde internet para emitir el certificado (challenge HTTP-01). En un servidor propio detrás de firewall/NAT, esto suele fallar ("Timeout during connect") y Traefik sirve su certificado autofirmado por defecto — el navegador va a marcar la conexión como no confiable, y las llamadas en segundo plano del SDK de Supabase (`fetch`/XHR) fallan en silencio con `ERR_CERT_AUTHORITY_INVALID` hasta que se acepte manualmente la excepción una vez por navegador (entrando directo a la URL de Kong y aceptando el aviso).

Esto es un parche temporal, no la solución. Antes de dar acceso a más usuarios además del superadmin, hace falta resolver esto en serio: abrir el puerto 80 hacia internet (requiere a quien administra la red), o pasar a un dominio propio con validación por DNS en vez de por HTTP.

## 3. Dar de alta al primer superadmin

Hasta que exista un superadmin no hay quien active usuarios desde una interfaz. Para el primero, es manual:

1. Que esa persona inicie sesión una vez en el sitio (así se crea su fila en `perfiles` vía el trigger).
2. Correr en el SQL Editor:
   ```sql
   update perfiles
   set es_superadmin = true, activo = true
   where email = 'la-persona@spseguridad.com.ar';
   ```

De ahí en adelante, activar usuarios y asignarles área/rol es tarea del panel de superadministrador (Fase 5) — hasta que ese panel exista, se puede seguir haciendo con `UPDATE` directos sobre `perfiles`.

## 4. Ya implementado (11 de agosto de 2026)

Lo que originalmente estaba listado acá como "próximos pasos" ya está hecho y en el sitio:

- **Login conectado**: `js/supabase-client.js` (cliente) + `js/auth.js` (botón de login/logout en el header, en las 6 páginas del sitio).
- **Home dinámico**: `js/home.js` arma qué mosaicos mostrar según `permisos_area_seccion` del área del usuario, y trae las novedades reales de la pizarra con su estado de lectura (usa las RPCs de `rpc_home.sql`).
- **Control de acceso en las páginas de cada mosaico**: `js/page-guard.js`, agregado a Mapa de Servicios, Sector Comunicaciones (+ sus 2 sub-páginas) y Directorio de Áreas. Es un control del lado del navegador, no reemplaza la protección real que da RLS sobre los datos — sirve mientras el contenido de esas páginas siga siendo HTML estático en vez de datos servidos desde Supabase.
- **Panel de superadministrador (primera versión)**: `pages/admin.html` + `js/admin.js` — alta/edición de usuarios (nombre, apellido, legajo, área, nivel, activo, superadmin) con guardado por fila. Acceso desde el botón "Administración" en el header (superadmins activos) o directo por URL.
- **Editor de la pizarra (primera versión)**: `pages/pizarra-editor.html` + `js/pizarra-editor.js` — alta/edición/borrado de novedades (título, cuerpo, categoría del catálogo, vigencia, áreas destinatarias), más gestión de categorías (alta/edición/borrado, sólo superadmin). Acceso desde el botón "Editor de novedades" en el header (quien tenga permiso de editar la sección `pizarra`, superadmin incluido) o directo por URL. Usa `fn_admin_novedades()` (`rpc_pizarra_editor.sql`) para listar todo sin el filtro de área que sí aplica el home.
- **Detalle de novedad**: `pages/novedad.html` + `js/novedad.js` — el feed del home (`js/home.js`) ahora muestra sólo un extracto (180 caracteres) de cada novedad con link a esta pantalla, pensado para cuando el cuerpo de una publicación sea más largo. Se marca como leída automáticamente al entrar acá, no al verse en el feed. Usa `fn_novedad_detalle()`, agregada a `rpc_home.sql` — **si ya habías corrido `rpc_home.sql` antes del 12 de agosto de 2026 (tarde), volvé a correrlo entero**, es seguro (sólo `create or replace function`, no rompe nada existente).
- **Paginador de la pizarra**: `js/home.js` ahora pagina el feed de novedades de a 10.
- **Panel de administración unificado**: `pages/panel-admin.html` + `js/panel-admin.js` agrupan Usuarios, Editor de la pizarra y Editor de fichas en un solo lugar, con una tarjeta por pantalla que sólo aparece si el usuario tiene ese permiso puntual. El header ahora muestra un único botón "Administración" (antes eran hasta 3 botones sueltos) que lleva ahí — cada pantalla individual sigue teniendo su propio control de acceso por si alguien entra directo por URL.
- **Schema + datos + editor + front de fichas de producto (circuito completo)**: `fichas` + `ficha_versiones` (`migracion_4_fichas_producto.sql`, ya en `schema.sql`), contenido real de las 5 fichas existentes migrado con `seed_fichas_producto.sql`, `pages/fichas-editor.html` + `js/fichas-editor.js` (alta/edición de fichas y versiones, identificación por formulario, las 7 pestañas de contenido por JSON validado, buscador que cruza todas las fichas/versiones/pestañas y lleva directo al campo), y `js/fichas-data-loader.js` — Mapa de Servicios y Sector Comunicaciones ya leen las fichas desde Supabase en vez de los archivos estáticos `js/fichas/versiones/*.js`, así que lo que se edita en el panel ahora sí se refleja en el sitio. `js/ficha-renderer.js` no se tocó: el loader arma `window.FICHA_VERSIONS` con la misma forma que tenían los archivos estáticos, sólo cambió de dónde sale el dato. Acceso al editor desde el botón "Editor de fichas" en el header (quien tenga permiso de editar mapa-servicios o sector-comunicaciones, superadmin incluido) o directo por URL. Los archivos `js/fichas/versiones/*.js` y los tres `js/fichas/<ficha>.js` sueltos quedaron sin usar (nadie los referencia ya) — se pueden borrar más adelante, no urgente. **Todavía sin probar en vivo contra el sitio desplegado.**

## 5. Pendiente

Ver los puntos 11 ("Estado de avance"), 12 ("Adenda 2") y 13 ("Qué falta para arrancar la Fase 5") de `Propuesta_Proyecto_Auth_Roles_CMS.docx` para el detalle completo. En resumen, en orden sugerido:

1. Resolver el certificado HTTPS real (punto 2.4) — bloqueante en serio ahora que se viene el alta de usuarios vía panel (punto 13 de la propuesta), no sólo antes de sumar usuarios sueltos.
2. Seguir completando los permisos reales por área en `permisos_area_seccion` a medida que se sumen roles (ya cargada la primera tanda: Directorio, Gerencia General, Admin y Finanzas, RRHH, Operaciones Técnicas, Procesos y Mejora Continua — ver `Permisos_por_Area_WebInternaSP.xlsx`).
3. ~~Cargar las primeras novedades reales~~ — hecho, el circuito de publicación y lectura ya se probó.
4. ~~Construir el editor de la pizarra y el panel de superadministrador~~ — primeras versiones hechas (12 de agosto de 2026), **sin probar todavía contra la base real**. Falta: probarlas en vivo, y sumarles lo que quede corto (por ejemplo, edición masiva, o validaciones más finas).
5. Definir de dónde sale el legajo de cada persona (carga manual o import de RRHH) — el panel ya tiene el campo editable, pero no hay una fuente de datos para completarlo en masa.
6. ~~Migrar el contenido estático de las páginas de cada mosaico a la base de datos~~ — hecho de punta a punta (12 de agosto de 2026): schema, datos, editor y el front de Mapa de Servicios / Sector Comunicaciones ya leen de Supabase (`js/fichas-data-loader.js`). Falta probarlo en vivo.
7. Implementar la notificación por email al publicar (punto 10 de la propuesta) — con el editor de la pizarra ya en pie, es el próximo candidato lógico.
8. Auditoría de actividad (punto 12.2) — etapa posterior, no bloquea nada de lo anterior.
