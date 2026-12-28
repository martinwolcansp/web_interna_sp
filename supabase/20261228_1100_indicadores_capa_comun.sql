-- 20261228_1100_indicadores_capa_comun.sql
-- Fase 2 de la reestructuración de la base, entrega 2d (Indicadores), paso 1.
--
--   1. ns_transaccion.oportunidad: nombre de la oportunidad (BUILTIN.DF de
--      t.opportunity). Lo usan las páginas de Instalaciones y Ampliaciones.
--      Lo carga datos-comunes-api desde esta entrega: hay que recargar los
--      períodos para completarlo en lo ya cargado.
--   2. Vistas v_ind_caso_ov y v_ind_caso_ov_linea: las OV de los casos y sus
--      líneas leídas de la capa común, con las mismas columnas que
--      ind_caso_ov e ind_caso_ov_linea. La relación caso–OV (qué OV son de
--      qué caso, y su alcance) sigue en ind_caso_ov, que carga
--      indicadores-api; el resto sale de ns_transaccion,
--      ns_transaccion_linea y la clasificación de ns_articulo:
--        - unidad comercial: la de la OV, si no la del presupuesto de origen,
--          si no la de la oportunidad (misma regla que indicadores-api);
--        - presupuesto: número del presupuesto de origen;
--        - líneas: categoría, subcategoría y elemento de ns_articulo (si el
--          artículo no está en el catálogo, se clasifica por el nombre de la
--          línea); mano de obra = el nombre empieza con MO; la mano de obra
--          de media jornada ("MO… 1/2") cuenta 0,5.
--
-- Solo agrega: todavía nadie lee las vistas. En el paso 2 las páginas pasan a
-- leerlas e indicadores-api deja de traer OV y líneas.
--
-- Permisos: las vistas se ejecutan con los permisos de su dueño (no
-- security_invoker) y filtran con fn_puede_tabla_indicadores, igual que las
-- tablas que reemplazan; las áreas de Indicadores no necesitan acceso a la
-- capa común.
--
-- Se puede correr más de una vez. Requiere 20261223_1600_datos_comunes_base.sql.

begin;

-- 1. Nombre de la oportunidad ----------------------------------------------
alter table public.ns_transaccion
  add column if not exists oportunidad text;

comment on column public.ns_transaccion.oportunidad is
  'Nombre de la oportunidad de NetSuite (BUILTIN.DF de opportunity). La carga datos-comunes-api.';

-- 2. Vistas de Indicadores ---------------------------------------------------
create or replace view public.v_ind_caso_ov as
select
  r.caso_id,
  r.ov_id,
  t.numero                      as ov_numero,
  t.fecha                       as fecha_ov,
  t.estado                      as estado_ov,
  t.oportunidad,
  t.total                       as monto,
  coalesce(t.comodato, false)   as es_comodato,
  t.unidad_comercial,
  p.numero                      as presupuesto,
  r.alcance,
  r.corrida_id,
  r.actualizado_en
from public.ind_caso_ov r
join public.ns_transaccion t      on t.id = r.ov_id and t.tipo = 'SalesOrd'
left join public.ns_transaccion p on p.id = t.presupuesto_origen_id
where (select public.fn_puede_tabla_indicadores('ind_caso_ov', 'ver'));

comment on view public.v_ind_caso_ov is
  'OV de productos de cada caso de Indicadores: relación de ind_caso_ov con los datos de la OV de la capa común (ns_transaccion). Reemplaza las columnas de datos de ind_caso_ov.';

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
    coalesce(a.categoria_producto, c.categoria)               as categoria,
    coalesce(a.subcategoria_producto, c.subcategoria)         as subcategoria,
    coalesce(l.articulo like 'MO%', false)                    as es_mo,
    r.alcance,
    r.corrida_id,
    r.actualizado_en
  from public.ind_caso_ov r
  join public.ns_transaccion_linea l on l.transaccion_id = r.ov_id
  left join public.ns_articulo a     on a.id = l.articulo_id
  left join lateral (
    select f.categoria, f.subcategoria
    from public.fn_ns_clasificar_nombre(l.articulo) f
    where a.id is null
  ) c on true
) x
where (select public.fn_puede_tabla_indicadores('ind_caso_ov_linea', 'ver'));

comment on view public.v_ind_caso_ov_linea is
  'Líneas de las OV de cada caso de Indicadores: relación de ind_caso_ov con ns_transaccion_linea y la clasificación de ns_articulo. Reemplaza a ind_caso_ov_linea.';

revoke all on public.v_ind_caso_ov, public.v_ind_caso_ov_linea from anon;
grant select on public.v_ind_caso_ov, public.v_ind_caso_ov_linea to authenticated;

select public.fn_registrar_migracion('20261228_1100_indicadores_capa_comun.sql',
  'Fase 2 (2d): oportunidad en ns_transaccion y vistas v_ind_caso_ov / v_ind_caso_ov_linea');

commit;

notify pgrst, 'reload schema';
