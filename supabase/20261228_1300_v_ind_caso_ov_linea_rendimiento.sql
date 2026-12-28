-- 20261228_1300_v_ind_caso_ov_linea_rendimiento.sql
-- Fase 2, entrega 2d: rendimiento de v_ind_caso_ov_linea.
--
-- La versión de 20261228_1100 llamaba a fn_ns_clasificar_nombre en cada
-- línea (lateral), aunque el artículo estuviera en ns_articulo y no hiciera
-- falta: ~17.000 líneas contra 152 patrones superaban el tiempo máximo de
-- consulta (statement timeout) al leer los elementos.
--
-- Ahora la clasificación sale de ns_articulo y la función se llama solo si el
-- artículo no está en el catálogo (coalesce evalúa la subconsulta solo
-- cuando hace falta). Mismas columnas y mismos valores.
--
-- Se puede correr más de una vez. Requiere 20261228_1100_indicadores_capa_comun.sql.

begin;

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
where (select public.fn_puede_tabla_indicadores('ind_caso_ov_linea', 'ver'));

comment on view public.v_ind_caso_ov_linea is
  'Líneas de las OV de cada caso de Indicadores: relación de ind_caso_ov con ns_transaccion_linea y la clasificación de ns_articulo. Reemplaza a ind_caso_ov_linea.';

create index if not exists ind_caso_ov_alcance_idx on public.ind_caso_ov (alcance, caso_id, ov_id);

select public.fn_registrar_migracion('20261228_1300_v_ind_caso_ov_linea_rendimiento.sql',
  'Fase 2 (2d): v_ind_caso_ov_linea sin clasificar por nombre cada línea (rendimiento)');

commit;

notify pgrst, 'reload schema';
