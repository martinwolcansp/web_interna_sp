-- =====================================================================
-- migracion_57_posventa_encuesta_casos.sql
-- Indicadores de Posventa: todos los casos de instalación de cada encuesta.
--
-- casos_ns guarda los casos del cliente asignados al Jefe de Instalaciones
-- - Alarmas Nuevas, en el orden en que la página busca la acción de
-- posventa: primero los creados hasta la fecha de la encuesta (del más
-- reciente al más viejo) y después los posteriores. La página muestra la
-- acción del primer caso que tenga una; si ninguno la tiene, muestra
-- "Sin acción" en el primero (caso_ns_*).
--
-- Formato: [{"id": 801760, "numero": "CAS_118855", "fecha": "2026-09-30"}, ...]
--
-- Después de correrla, redesplegar indicadores-api y tocar
-- "Actualizar ahora" en la página.
--
-- Segura de correr más de una vez.
-- =====================================================================

begin;

alter table ind_posventa_encuesta
  add column if not exists casos_ns jsonb not null default '[]'::jsonb;

comment on column ind_posventa_encuesta.casos_ns is 'Casos de instalación del cliente en orden de búsqueda de la acción posventa: [{id, numero, fecha}].';

commit;

notify pgrst, 'reload schema';
