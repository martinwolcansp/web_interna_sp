-- 20261224_1200_v_cli_compra.sql
-- Fase 2 de la reestructuración de la base, entrega 2c (Clientes), paso 1.
--
-- Vista v_cli_compra: las compras de la Segmentación de Clientes activos
-- leídas de la capa común (ns_transaccion), con las mismas columnas que
-- cli_compra y el mismo criterio que hoy aplica clientes-api (app/compras.py):
--   - OV (SalesOrd) de tipo "Orden de Venta PRODUCTOS" (código 1);
--   - unidad de negocio "Alarmas : Nuevas" o "Alarmas : Comodato";
--   - vigentes (no anuladas ni canceladas);
--   - a nombre de una entidad de la base de clientes: un establecimiento
--     (cli_establecimiento) o un cliente principal (cli_cliente). La compra se
--     asigna al cliente principal; si la entidad es un establecimiento, queda
--     en establecimiento_ns_id (también cuando el cliente principal es
--     establecimiento de sí mismo, modelo viejo con cuenta ByKom propia).
--   - unidad comercial: solo la propia de la OV, como Clientes desde el 30/10.
--
-- Solo agrega: todavía nadie la lee. En el paso 2 (otra migración) v_cli_cliente
-- y la página de Segmentación pasan a leerla y clientes-api deja de cargar
-- cli_compra.
--
-- Permisos: la vista se ejecuta con los permisos de su dueño (no
-- security_invoker), así las áreas de Clientes no necesitan acceso a toda la
-- capa común; filtra por "ver" en clientes-segmentacion, igual que cli_compra.
--
-- Se puede correr más de una vez.
-- Requiere 20261223_1600_datos_comunes_base.sql.

begin;

create or replace view public.v_cli_compra as
select
  t.id                                   as ov_id,
  'nuevas'::text                         as alcance,
  t.numero,
  t.fecha,
  coalesce(e.cliente_ns_id, c.ns_id)     as cliente_ns_id,
  t.cliente_id                           as entidad_ns_id,
  e.ns_id                                as establecimiento_ns_id,
  t.unidad_negocio,
  case when t.unidad_comercial_origen = 'ov' then t.unidad_comercial end as unidad_comercial,
  case when t.unidad_comercial_origen = 'ov' then 'ov'::text end         as unidad_comercial_origen,
  coalesce(t.comodato, false)            as es_comodato,
  t.total,
  t.estado,
  t.oportunidad_id,
  t.presupuesto_origen_id                as presupuesto_id,
  true                                   as vigente,
  t.actualizado_en
from public.ns_transaccion t
left join public.cli_establecimiento e on e.ns_id = t.cliente_id and e.vigente
left join public.cli_cliente c         on c.ns_id = t.cliente_id and c.vigente
where t.tipo = 'SalesOrd'
  and t.tipo_ov = 'Orden de Venta PRODUCTOS'
  and t.unidad_negocio in ('Alarmas : Nuevas', 'Alarmas : Comodato')
  and t.vigente
  and (e.ns_id is not null or c.ns_id is not null)
  and (select public.fn_tiene_permiso('clientes-segmentacion', 'ver'));

comment on view public.v_cli_compra is
  'Compras de la Segmentación de Clientes (OV de productos de Alarmas : Nuevas y Comodato, vigentes, desde 2022), leídas de ns_transaccion. Reemplaza a cli_compra (alcance nuevas). Filtra por ver en clientes-segmentacion.';

revoke all on public.v_cli_compra from anon;
grant select on public.v_cli_compra to authenticated;

create index if not exists ns_transaccion_cliente_compra_idx
  on public.ns_transaccion (cliente_id)
  where tipo = 'SalesOrd';

select public.fn_registrar_migracion('20261224_1200_v_cli_compra.sql',
  'Fase 2 (2c): vista v_cli_compra de Clientes sobre la capa común');

commit;

notify pgrst, 'reload schema';
