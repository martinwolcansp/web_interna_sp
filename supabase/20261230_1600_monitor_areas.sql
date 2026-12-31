-- 20261230_1600_monitor_areas.sql
-- Mosaico "Seguimiento de Transacciones Operativas": agrupa los monitores de cada área.
--
--   monitor-areas            mosaico general (pages/monitor-areas.html)
--   integracion-ghl-ns       pasa a llamarse "Seguimiento - Comercial".
--                            El id NO cambia: lo usan las políticas RLS, los
--                            servicios de la integración y los permisos.
--   monitor-nuevos-clientes  área Nuevos Clientes (en preparación)
--
-- Permisos: las áreas que hoy ven integracion-ghl-ns reciben 'ver' en las dos
-- secciones nuevas, para que nadie pierda el acceso. Solo la primera vez: si
-- se vuelve a correr no repone permisos quitados a mano.
--
-- Correr ANTES de publicar la web. Se puede correr más de una vez.

begin;

create temp table _secciones_nuevas on commit drop as
select v.id
from (values ('monitor-areas'), ('monitor-nuevos-clientes')) as v(id)
where not exists (select 1 from public.secciones s where s.id = v.id);

insert into public.secciones (id, nombre, tipo) values
  ('monitor-areas',           'Seguimiento de Transacciones Operativas',                   'mosaico'),
  ('integracion-ghl-ns',      'Seguimiento - Comercial',       'mosaico'),
  ('monitor-nuevos-clientes', 'Seguimiento - Nuevos Clientes', 'general')
on conflict (id) do update set
  nombre = excluded.nombre,
  tipo   = excluded.tipo;

insert into public.permisos_area_seccion (area_id, seccion_id, nivel_acceso)
select distinct p.area_id, n.id, 'ver'
from public.permisos_area_seccion p
cross join _secciones_nuevas n
where p.seccion_id = 'integracion-ghl-ns'
on conflict (area_id, seccion_id, nivel_acceso) do nothing;

select public.fn_registrar_migracion('20261230_1600_monitor_areas.sql',
  'Mosaico Seguimiento de Transacciones Operativas (monitor-areas) con Comercial y Nuevos Clientes');

commit;
