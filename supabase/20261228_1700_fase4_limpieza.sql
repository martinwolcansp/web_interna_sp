-- 20261228_1700_fase4_limpieza.sql
-- Fase 4 de la reestructuración de la base: limpieza de lo que quedó sin uso
-- después de la Fase 2. ES LA ÚNICA MIGRACIÓN QUE BORRA DATOS: correr solo con
-- un backup previo de la base del ambiente.
--
--   1. v_ind_caso_ov_linea pasa a tomar el permiso de ind_caso_ov (la tabla de
--      la relación caso–OV) en lugar de ind_caso_ov_linea, que se borra.
--   2. Se borran las tablas que reemplazó la capa común:
--        cli_compra                  → v_cli_compra (entrega 2c)
--        ind_caso_ov_linea           → v_ind_caso_ov_linea (entrega 2d)
--        informe_mkt_ns_presupuesto  → v_mkt_presupuesto (entrega 2e)
--   3. ind_caso_ov queda solo con la relación caso–OV: se borran las columnas
--      de datos de la OV, que ahora salen de ns_transaccion (v_ind_caso_ov).
--
-- Antes de borrar, verifica que ninguna vista dependa de lo que se borra
-- (drop sin cascade: si algo depende, la migración falla y no borra nada).
-- Se puede correr más de una vez. Requiere las migraciones de la Fase 2.

begin;

-- 1. Permiso de la vista de líneas ------------------------------------------
create or replace view public.v_ind_caso_ov_linea as
select
  x.caso_id,
  x.ov_id,
  x.linea_id,
  x.item_id,
  x.articulo,
  x.item_tipo,
  case when x.es_mo and x.articulo like '%1/2%' then x.cantidad / 2 else x.cantidad end as cantidad,
  x.categoria,
  x.subcategoria,
  x.es_mo,
  coalesce(x.articulo, '') <> ''
    and coalesce(x.item_tipo, '') not in ('TaxItem', 'Discount', 'Subtotal', 'Description',
                                          'Markup', 'Payment', 'Group', 'EndGroup')
    and not x.es_mo
    and x.categoria not in ('Servicios', 'Administrativo', 'Interno')
    and x.subcategoria <> 'Cableado'                       as es_elemento,
  x.alcance,
  x.corrida_id,
  x.actualizado_en
from (
  select
    r.caso_id,
    r.ov_id,
    l.linea_id,
    l.articulo_id                                             as item_id,
    l.articulo,
    l.tipo_articulo                                           as item_tipo,
    l.cantidad,
    coalesce(a.categoria_producto,
             (select f.categoria from public.fn_ns_clasificar_nombre(l.articulo) f))       as categoria,
    coalesce(a.subcategoria_producto,
             (select f.subcategoria from public.fn_ns_clasificar_nombre(l.articulo) f))    as subcategoria,
    coalesce(l.articulo like 'MO%', false)                    as es_mo,
    r.alcance,
    r.corrida_id,
    r.actualizado_en
  from public.ind_caso_ov r
  join public.ns_transaccion_linea l on l.transaccion_id = r.ov_id
  left join public.ns_articulo a     on a.id = l.articulo_id
) x
where (select public.fn_puede_tabla_indicadores('ind_caso_ov', 'ver'));

delete from public.ind_tabla_area where tabla = 'ind_caso_ov_linea';

-- 2. Tablas reemplazadas por la capa común ------------------------------------
drop table if exists public.cli_compra;
drop table if exists public.ind_caso_ov_linea;
drop table if exists public.informe_mkt_ns_presupuesto;

-- 3. ind_caso_ov: solo la relación caso–OV ------------------------------------
alter table public.ind_caso_ov
  drop column if exists ov_numero,
  drop column if exists fecha_ov,
  drop column if exists estado_ov,
  drop column if exists oportunidad,
  drop column if exists monto,
  drop column if exists es_comodato,
  drop column if exists unidad_comercial,
  drop column if exists presupuesto;

comment on table public.ind_caso_ov is
  'Relación caso de instalación → OV de productos, con el alcance del área que la cargó. Los datos de la OV y sus líneas se leen de la capa común con v_ind_caso_ov y v_ind_caso_ov_linea.';

select public.fn_registrar_migracion('20261228_1700_fase4_limpieza.sql',
  'Fase 4: borra cli_compra, ind_caso_ov_linea, informe_mkt_ns_presupuesto y las columnas de datos de ind_caso_ov');

commit;

notify pgrst, 'reload schema';
