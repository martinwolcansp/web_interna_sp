-- 20261228_1500_mkt_presupuesto_capa_comun.sql
-- Fase 2 de la reestructuración de la base, entrega 2e (Informe MKT), paso 1.
--
--   1. ns_transaccion.cliente_codigo: código de la entidad en NetSuite
--      (entityid, ej. C01277). Lo muestra el bloque de Visitas del Informe
--      MKT como "ID". Lo carga datos-comunes-api desde esta entrega: hay que
--      recargar los períodos para completarlo en lo ya cargado.
--   2. Vista v_mkt_presupuesto: los presupuestos de la capa común con las
--      mismas columnas que informe_mkt_ns_presupuesto (id_interno, fecha,
--      id_cliente_crm, fila) y la fila con los mismos campos que arma hoy
--      informe-mkt-api (app/netsuite.py, ETIQUETAS_PRESUPUESTO). "Tipo de
--      establecimiento" es la unidad comercial propia del presupuesto.
--
-- Solo agrega: todavía nadie lee la vista. En el paso 2 informe-mkt-api la
-- lee en lugar de la tabla y fn_cli_sin_compra toma los presupuestos de la
-- capa común.
--
-- Permisos: la vista se ejecuta con los permisos de su dueño y filtra por
-- "ver" en informes-mkt, igual que la tabla que reemplaza.
--
-- Se puede correr más de una vez. Requiere 20261228_1100_indicadores_capa_comun.sql
-- (columna oportunidad).

begin;

alter table public.ns_transaccion
  add column if not exists cliente_codigo text;

comment on column public.ns_transaccion.cliente_codigo is
  'Código de la entidad en NetSuite (entityid, ej. C01277). La carga datos-comunes-api.';

create or replace view public.v_mkt_presupuesto as
select
  t.id                 as id_interno,
  t.fecha,
  t.id_cliente_crm,
  jsonb_build_object(
    'ID interno',               t.id,
    'Fecha',                    to_char(t.fecha, 'YYYY-MM-DD'),
    'Presupuesto',              t.numero,
    'Representante de Ventas',  t.representante,
    'Estado',                   t.estado,
    'Total',                    t.total,
    'ID',                       t.cliente_codigo,
    'Cliente',                  t.cliente,
    'ID CLIENTE CRM',           t.id_cliente_crm,
    'Oportunidad',              t.oportunidad,
    'Comodato',                 case when t.comodato then 'T' else 'F' end,
    'Tipo de establecimiento',  case when t.unidad_comercial_origen = 'presupuesto' then t.unidad_comercial end
  )                    as fila,
  t.actualizado_en
from public.ns_transaccion t
where t.tipo = 'Estimate'
  and (select public.fn_tiene_permiso('informes-mkt', 'ver'));

comment on view public.v_mkt_presupuesto is
  'Presupuestos de la capa común (ns_transaccion) con las columnas de informe_mkt_ns_presupuesto, para el bloque de Visitas del Informe MKT. Filtra por ver en informes-mkt.';

revoke all on public.v_mkt_presupuesto from anon;
grant select on public.v_mkt_presupuesto to authenticated;

create index if not exists ns_transaccion_estimate_crm_idx
  on public.ns_transaccion (id_cliente_crm, fecha)
  where tipo = 'Estimate';

select public.fn_registrar_migracion('20261228_1500_mkt_presupuesto_capa_comun.sql',
  'Fase 2 (2e): cliente_codigo en ns_transaccion y vista v_mkt_presupuesto');

commit;

notify pgrst, 'reload schema';
