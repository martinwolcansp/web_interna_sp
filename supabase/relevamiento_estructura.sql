-- Relevamiento de estructura de la base — Web Interna SP
-- Solo lectura: consulta el catálogo de Postgres, no toca datos ni estructura.
-- Uso: SQL Editor de Supabase Studio, sin límite de filas → Export → CSV.
-- Con ese CSV se regenera BASE_DE_DATOS.md:
--   python generar_doc_base.py <archivo.csv> BASE_DE_DATOS.md

with
esquemas as (
  select n.oid, n.nspname
  from pg_namespace n
  where n.nspname not in (
      'pg_catalog','information_schema','pg_toast',
      'auth','storage','realtime','_realtime',
      'supabase_functions','supabase_migrations',
      'extensions','graphql','graphql_public',
      'vault','pgsodium','pgsodium_masks',
      'net','cron','pgbouncer','_analytics','_supavisor'
    )
    and n.nspname not like 'pg_temp%'
    and n.nspname not like 'pg_toast_temp%'
),
objetos as (
  select c.oid, e.nspname as esquema, c.relname as nombre, c.relkind,
         c.relrowsecurity, c.reltuples
  from pg_class c
  join esquemas e on e.oid = c.relnamespace
  where c.relkind in ('r','p','v','m')
    and not exists (
      select 1 from pg_depend dp
      where dp.objid = c.oid and dp.deptype = 'e'
    )
)

-- 1) Tablas y vistas
select
  case t.relkind
    when 'r' then 'tabla'
    when 'p' then 'tabla'
    when 'v' then 'vista'
    when 'm' then 'vista_materializada'
  end                                   as tipo,
  t.esquema || '.' || t.nombre          as nombre,
  jsonb_build_object(
    'comentario', obj_description(t.oid, 'pg_class'),
    'rls_activa', t.relrowsecurity,
    'filas_estimadas', case when t.reltuples < 0 then null else t.reltuples::bigint end,
    'columnas', (
      select jsonb_agg(jsonb_build_object(
               'nombre', a.attname,
               'tipo', format_type(a.atttypid, a.atttypmod),
               'admite_nulo', not a.attnotnull,
               'default', pg_get_expr(d.adbin, d.adrelid),
               'comentario', col_description(t.oid, a.attnum)
             ) order by a.attnum)
      from pg_attribute a
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
    ),
    'restricciones', (
      select jsonb_agg(jsonb_build_object(
               'nombre', k.conname,
               'tipo', case k.contype
                         when 'p' then 'PK'
                         when 'f' then 'FK'
                         when 'u' then 'UNIQUE'
                         when 'c' then 'CHECK'
                         when 'x' then 'EXCLUDE'
                         else k.contype::text
                       end,
               'definicion', pg_get_constraintdef(k.oid)
             ) order by k.contype, k.conname)
      from pg_constraint k
      where k.conrelid = t.oid
    ),
    'indices', (
      select jsonb_agg(pg_get_indexdef(i.indexrelid))
      from pg_index i
      where i.indrelid = t.oid and not i.indisprimary
    ),
    'politicas_rls', (
      select jsonb_agg(jsonb_build_object(
               'nombre', p.policyname,
               'comando', p.cmd,
               'roles', to_jsonb(p.roles::text[]),
               'permisiva', p.permissive,
               'using', p.qual,
               'with_check', p.with_check
             ) order by p.policyname)
      from pg_policies p
      where p.schemaname = t.esquema and p.tablename = t.nombre
    ),
    'triggers', (
      select jsonb_agg(pg_get_triggerdef(tg.oid) order by tg.tgname)
      from pg_trigger tg
      where tg.tgrelid = t.oid and not tg.tgisinternal
    ),
    'definicion_vista', case when t.relkind in ('v','m')
                             then pg_get_viewdef(t.oid, true) end
  )                                     as detalle
from objetos t

union all

-- 2) Funciones y procedimientos (sin las que vienen de extensiones)
select
  'funcion',
  e.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
  jsonb_build_object(
    'retorna', pg_get_function_result(p.oid),
    'lenguaje', l.lanname,
    'security_definer', p.prosecdef,
    'comentario', obj_description(p.oid, 'pg_proc'),
    'cuerpo', p.prosrc
  )
from pg_proc p
join esquemas e on e.oid = p.pronamespace
join pg_language l on l.oid = p.prolang
where p.prokind in ('f','p')
  and not exists (
    select 1 from pg_depend dp
    where dp.objid = p.oid and dp.deptype = 'e'
  )

union all

-- 3) Tipos enumerados
select
  'enum',
  e.nspname || '.' || ty.typname,
  jsonb_build_object(
    'valores', (select jsonb_agg(en.enumlabel order by en.enumsortorder)
                from pg_enum en where en.enumtypid = ty.oid)
  )
from pg_type ty
join esquemas e on e.oid = ty.typnamespace
where ty.typtype = 'e'

union all

-- 4) Extensiones instaladas y versión de Postgres
select
  'meta',
  'extensiones_y_version',
  jsonb_build_object(
    'generado', now(),
    'version_postgres', version(),
    'extensiones', (select jsonb_agg(extname || ' ' || extversion order by extname)
                    from pg_extension)
  )

order by 1, 2;
