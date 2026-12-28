-- 20261228_1000_v_cli_cliente_capa_comun.sql
-- Fase 2 de la reestructuración de la base, entrega 2c (Clientes), paso 2.
--
-- v_cli_cliente pasa a tomar las compras de v_cli_compra (capa común,
-- 20261224_1200_v_cli_compra.sql) en lugar de cli_compra. Mismas columnas y
-- mismos valores (validado en desarrollo el 28/12/2026: 3.516 OV y 2.094
-- clientes, sin diferencias). Las compras se suman una vez para todos los
-- clientes (group by) en lugar de una subconsulta por cliente.
--
-- Después de esta migración se publican la página de Segmentación (lee
-- v_cli_compra) y clientes-api (deja de cargar cli_compra). La tabla
-- cli_compra queda sin uso y se borra en la Fase 4.
--
-- Se puede correr más de una vez. Requiere 20261224_1200_v_cli_compra.sql.

begin;

drop view if exists public.v_cli_cliente;

create view public.v_cli_cliente with (security_invoker = true) as
with compras as (
  select cp.cliente_ns_id,
         count(*)                                as compras,
         count(*) filter (where cp.es_comodato)  as compras_comodato,
         max(cp.fecha)                           as ultima_compra,
         sum(cp.total)                           as monto_total
  from public.v_cli_compra cp
  group by cp.cliente_ns_id
),
ultima as (
  select distinct on (cp.cliente_ns_id)
         cp.cliente_ns_id, cp.unidad_negocio, cp.unidad_comercial, cp.es_comodato
  from public.v_cli_compra cp
  order by cp.cliente_ns_id, cp.fecha desc, cp.ov_id desc
)
select
  c.*,
  coalesce(e.establecimientos, 0)          as establecimientos,
  coalesce(e.establecimientos_activos, 0)  as establecimientos_activos,
  coalesce(e.establecimientos, 0) - coalesce(e.establecimientos_activos, 0) as establecimientos_inactivos,
  e.cuentas,
  e.estados,
  coalesce(k.compras, 0)                   as compras,
  coalesce(k.compras_comodato, 0)          as compras_comodato,
  k.ultima_compra,
  u.unidad_negocio                         as ultima_unidad_negocio,
  u.unidad_comercial                       as ultima_unidad_comercial,
  u.es_comodato                            as ultima_es_comodato,
  k.monto_total,
  ct.id                                    as contacto_id
from public.cli_cliente c
left join lateral (
  select
    count(*)                                         as establecimientos,
    count(*) filter (where es.activo)                as establecimientos_activos,
    string_agg(distinct es.nro_cuenta, ', ')         as cuentas,
    string_agg(distinct es.estado_servicio, ', ')    as estados
  from public.cli_establecimiento es
  where es.cliente_ns_id = c.ns_id and es.vigente
) e on true
left join compras k on k.cliente_ns_id = c.ns_id
left join ultima u  on u.cliente_ns_id = c.ns_id
left join public.contacto ct on ct.ghl_contact_id = c.ghl_contact_id;

comment on view public.v_cli_cliente is
  'Clientes con establecimientos activos/inactivos, compras de instalaciones nuevas (v_cli_compra: OV de productos de Alarmas : Nuevas y Comodato desde 2022, de la capa común) y contacto de la integración GHL (contacto.id).';

grant select on public.v_cli_cliente to authenticated;

select public.fn_registrar_migracion('20261228_1000_v_cli_cliente_capa_comun.sql',
  'Fase 2 (2c): v_cli_cliente toma las compras de v_cli_compra');

commit;

notify pgrst, 'reload schema';
