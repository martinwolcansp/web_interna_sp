-- 20261222_1900_registro_migraciones.sql
-- Registro de migraciones: qué archivos de supabase/ se corrieron en esta base.
--
-- Cada base (desarrollo y producción) tiene su propia tabla, así que una
-- consulta muestra qué se aplicó en cada ambiente. Antes de un pase, se compara
-- con producción para saber qué falta correr.
--
-- Regla desde esta migración: cada migración nueva termina con
--   select public.fn_registrar_migracion('<nombre del archivo>', '<qué hace>');
--
-- Solo agrega: se puede correr más de una vez.
-- Va antes que cualquier otra migración nueva (por eso la hora 19:00).

-- 1. Tabla ------------------------------------------------------------------
create table if not exists public.schema_migraciones (
  archivo          text primary key,
  descripcion      text,
  aplicada_en      timestamptz not null default now(),
  ultima_ejecucion timestamptz not null default now(),
  ejecuciones      integer     not null default 1,
  registrada_por   text        not null default current_user
);

comment on table public.schema_migraciones is
  'Migraciones de supabase/ aplicadas en esta base. Cada migración se registra al final con fn_registrar_migracion. Antes de un pase, comparar con producción para saber qué falta correr.';
comment on column public.schema_migraciones.archivo is
  'Nombre del archivo en supabase/ (ej. 20261222_2000_vendedor_ghl.sql).';
comment on column public.schema_migraciones.aplicada_en is
  'Primera vez que se corrió en esta base.';
comment on column public.schema_migraciones.ultima_ejecucion is
  'Última vez que se corrió (las migraciones se pueden correr más de una vez).';
comment on column public.schema_migraciones.ejecuciones is
  'Cuántas veces se corrió en esta base.';
comment on column public.schema_migraciones.registrada_por is
  'Rol de base de datos que la corrió (desde Studio suele ser postgres).';

-- Solo la lee el superadmin desde la web; se escribe únicamente desde el
-- SQL Editor (rol postgres, que no pasa por RLS) con fn_registrar_migracion.
alter table public.schema_migraciones enable row level security;

drop policy if exists schema_migraciones_lectura on public.schema_migraciones;
create policy schema_migraciones_lectura on public.schema_migraciones
  for select using (fn_es_superadmin());

-- 2. Función para registrar -------------------------------------------------
create or replace function public.fn_registrar_migracion(p_archivo text, p_descripcion text default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into schema_migraciones (archivo, descripcion)
  values (p_archivo, p_descripcion)
  on conflict (archivo) do update
    set ultima_ejecucion = now(),
        ejecuciones      = schema_migraciones.ejecuciones + 1,
        descripcion      = coalesce(excluded.descripcion, schema_migraciones.descripcion);
$$;

comment on function public.fn_registrar_migracion(text, text) is
  'Registra (o vuelve a registrar) una migración en schema_migraciones. Se llama al final de cada migración, desde el SQL Editor.';

-- Nadie la llama desde la web ni desde los servicios.
revoke all on function public.fn_registrar_migracion(text, text) from public, anon, authenticated;

-- 3. Línea de base ----------------------------------------------------------
-- Todo lo anterior a este registro (schema.sql, migracion_2 a migracion_57,
-- seeds, rpc_*, permisos_area_seccion_v*, actualizar_hogar_venta_*) queda como
-- una sola fila: no hay forma de saber la fecha en que se corrió cada uno.
-- En desarrollo es el clon de producción del 11/12/2026.
insert into public.schema_migraciones (archivo, descripcion, aplicada_en, ultima_ejecucion)
values ('00000000_0000_linea_base',
        'Estado de la base antes del registro: schema.sql, migracion_2 a migracion_57 y scripts anteriores, sin registro individual. Desarrollo = clon de producción del 11/12/2026.',
        '2026-12-11', '2026-12-11')
on conflict (archivo) do nothing;

-- 4. Esta migración ----------------------------------------------------------
select public.fn_registrar_migracion('20261222_1900_registro_migraciones.sql',
                                     'Registro de migraciones: tabla schema_migraciones y fn_registrar_migracion.');

-- 5. Consulta para antes de cada pase (correr en desarrollo y en producción,
--    y comparar las dos listas):
--   select archivo, aplicada_en, ejecuciones, descripcion
--   from public.schema_migraciones
--   order by archivo;
