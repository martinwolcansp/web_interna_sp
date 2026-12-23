-- 20261223_1600_datos_comunes_base.sql
-- Fase 2 de la reestructuración de la base, entrega 2b: base de la capa común
-- de transacciones (datos-comunes-api).
--
--   1. Sección de permisos "datos-comunes" (tipo general, no es un mosaico).
--      Arranca con los mismos permisos por área que "informes-mkt", así
--      nadie pierde acceso.
--   2. RLS de las tablas comunes (ns_sincronizacion, ns_articulo,
--      ns_articulo_precio, ns_transaccion, ns_transaccion_linea y la tabla
--      nueva ns_patron_categoria): ver/editar con "datos-comunes" o, mientras
--      conviven, con "informes-mkt". Las familias de MKT (ns_familia_articulo,
--      ns_articulo_familia) no se tocan: son solo del Informe MKT.
--   3. ns_transaccion: columnas nuevas que hoy cada módulo trae por su cuenta.
--      Las llena datos-comunes-api desde la entrega 2c; hasta entonces quedan
--      vacías y nadie las lee.
--        unidad_negocio           clase de la línea principal (nombre completo)
--        unidad_comercial         regla única: la de la transacción; si no
--                                 tiene, la del presupuesto de origen (OV);
--                                 si no, la de la oportunidad
--        unidad_comercial_origen  ov | presupuesto | oportunidad (de dónde
--                                 salió unidad_comercial; Clientes usa solo
--                                 las de origen "ov")
--        categoria                custbody_3k_categoria, con la misma regla
--        titulo                   título (Indicadores deduce el tipo de
--                                 trabajo de los casos viejos)
--        vigente                  calculada: false si el estado dice anulada
--                                 o cancelada (como hace hoy Clientes)
--      El tipo admite además CustInvc (facturas), para más adelante.
--      La entidad de la transacción ya está en cliente_id (cliente o
--      establecimiento): no hace falta otra columna.
--   4. ns_articulo: clasificación por nombre que hoy calcula indicadores-api
--      (reglas de PatronesCategorias del Power BI). Los patrones quedan en la
--      tabla ns_patron_categoria y un trigger clasifica cada artículo al
--      cargarse. Si se cambia un patrón, se reclasifica todo el catálogo.
--        categoria_producto, subcategoria_producto, es_mano_obra, es_elemento
--
-- Solo agrega (no borra datos). Se puede correr más de una vez.
-- Requiere 20261222_1900_registro_migraciones.sql (fn_registrar_migracion).

begin;

-- 1. Sección y permisos ----------------------------------------------------
insert into public.secciones (id, nombre, tipo) values
  ('datos-comunes', 'Datos comunes de NetSuite', 'general')
on conflict (id) do update set
  nombre = excluded.nombre,
  tipo   = excluded.tipo;

insert into public.permisos_area_seccion (area_id, seccion_id, nivel_acceso)
select p.area_id, 'datos-comunes', p.nivel_acceso
from public.permisos_area_seccion p
where p.seccion_id = 'informes-mkt'
on conflict do nothing;

-- 2. ns_transaccion: columnas nuevas ---------------------------------------
alter table public.ns_transaccion
  add column if not exists unidad_negocio          text,
  add column if not exists unidad_comercial        text,
  add column if not exists unidad_comercial_origen text,
  add column if not exists categoria               text,
  add column if not exists titulo                  text,
  add column if not exists vigente                 boolean
    generated always as (
      not (upper(coalesce(estado, '')) like '%ANULAD%'
           or upper(coalesce(estado, '')) like '%CANCEL%')
    ) stored;

do $$
declare c text;
begin
  -- Tipo: se reemplaza el CHECK original (Estimate, SalesOrd) por uno que
  -- también admite CustInvc. Se busca por definición porque el nombre lo
  -- puso PostgreSQL.
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.ns_transaccion'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%Estimate%'
  loop
    execute format('alter table public.ns_transaccion drop constraint %I', c);
  end loop;
  alter table public.ns_transaccion
    add constraint ns_transaccion_tipo_check
    check (tipo in ('Estimate', 'SalesOrd', 'CustInvc'));

  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.ns_transaccion'::regclass
                   and conname = 'ns_transaccion_uc_origen_check') then
    alter table public.ns_transaccion
      add constraint ns_transaccion_uc_origen_check
      check (unidad_comercial_origen in ('ov', 'presupuesto', 'oportunidad'));
  end if;
end $$;

create index if not exists ns_transaccion_modificado_idx on public.ns_transaccion (modificado_en);
create index if not exists ns_transaccion_cliente_idx    on public.ns_transaccion (cliente_id);

comment on column public.ns_transaccion.cliente_id is
  'Entidad de la transacción en NetSuite (t.entity): el cliente o el establecimiento a cuyo nombre está.';
comment on column public.ns_transaccion.unidad_negocio is
  'Unidad de negocio (clase de la línea principal), nombre completo. La carga datos-comunes-api.';
comment on column public.ns_transaccion.unidad_comercial is
  'Unidad comercial: la de la transacción; si no tiene, la del presupuesto de origen; si no, la de la oportunidad.';
comment on column public.ns_transaccion.unidad_comercial_origen is
  'De dónde salió unidad_comercial: ov, presupuesto u oportunidad.';
comment on column public.ns_transaccion.categoria is
  'Categoría comercial (custbody_3k_categoria), con la misma regla que unidad_comercial.';
comment on column public.ns_transaccion.titulo is
  'Título de la transacción en NetSuite.';
comment on column public.ns_transaccion.vigente is
  'Calculada: false si el estado es anulada o cancelada.';

-- 3. Patrones de clasificación de artículos --------------------------------
create table if not exists public.ns_patron_categoria (
  patron        text primary key,
  categoria     text not null,
  subcategoria  text not null,
  prioridad     int  not null
);

comment on table public.ns_patron_categoria is
  'Reglas para clasificar artículos por nombre (PatronesCategorias del Power BI). Gana la menor prioridad; a igual prioridad, el patrón primero en orden alfabético. Si se cambia, se reclasifica ns_articulo.';

insert into public.ns_patron_categoria (patron, categoria, subcategoria, prioridad) values
  ('INSTAL', 'Servicios', 'Instalación', 1),
  ('MANO DE OBRA', 'Servicios', 'Mano de Obra', 1),
  ('M.O.', 'Servicios', 'Mano de Obra', 1),
  ('MO -', 'Servicios', 'Mano de Obra', 1),
  ('AJUSTE', 'Servicios', 'Ajustes y Reparaciones', 1),
  ('REPARACION', 'Servicios', 'Ajustes y Reparaciones', 1),
  ('MIGRACION', 'Servicios', 'Migraciones', 1),
  ('RECONEXION', 'Servicios', 'Reconexiones', 1),
  ('HORA', 'Servicios', 'Vigilancia Física', 1),
  ('CUOTA', 'Servicios', 'Cuotas / Abonos', 1),
  ('ALQUILER', 'Servicios', 'Cuotas / Abonos', 1),
  ('FACT', 'Administrativo', 'Facturación', 2),
  ('ANTIC', 'Administrativo', 'Anticipos', 2),
  ('CHEQUE', 'Administrativo', 'Financiero', 2),
  ('DESCUENTO', 'Administrativo', 'Financiero', 2),
  ('RECARGO', 'Administrativo', 'Financiero', 2),
  ('PROVISORIO', 'Administrativo', 'Interno', 2),
  ('ABO', 'Administrativo', 'Abono', 2),
  ('KIT-', 'Equipamiento', 'Kits', 3),
  ('KIT ', 'Equipamiento', 'Kits', 3),
  ('COMERCIO SEGURO', 'Equipamiento', 'Kit Seguridad', 3),
  ('CAMARA', 'Equipamiento', 'Cámaras', 4),
  ('DVR', 'Equipamiento', 'Grabadores', 4),
  ('NVR', 'Equipamiento', 'Grabadores', 4),
  ('DISCO', 'Equipamiento', 'Almacenamiento Video', 4),
  ('EZVIZ', 'Equipamiento', 'Cámaras', 4),
  ('TARJETA MEMORIA', 'Equipamiento', 'Almacenamiento Video', 4),
  ('CENTRAL', 'Equipamiento', 'Centrales de Alarma', 5),
  ('PANEL', 'Equipamiento', 'Centrales de Alarma', 5),
  ('HUB', 'Equipamiento', 'Centrales de Alarma', 5),
  ('GARNET', 'Equipamiento', 'Centrales de Alarma', 5),
  ('PC732', 'Equipamiento', 'Centrales de Alarma', 5),
  ('PC-732T', 'Equipamiento', 'Centrales de Alarma', 5),
  ('TECLADO', 'Equipamiento', 'Teclado Alarma', 5),
  ('LCD732', 'Equipamiento', 'Teclado Alarma', 5),
  ('LED732', 'Equipamiento', 'Teclado Alarma', 5),
  ('K32', 'Equipamiento', 'Teclado Alarma', 5),
  ('PLACA', 'Equipamiento', 'Placa Electrónica', 5),
  ('PIR', 'Equipamiento', 'Sensor Movimiento', 6),
  ('INFRARROJO', 'Equipamiento', 'Sensor Movimiento', 6),
  ('INF', 'Equipamiento', 'Sensor Movimiento', 6),
  ('BARRERA', 'Equipamiento', 'Sensor Movimiento', 6),
  ('MAGNETICO', 'Equipamiento', 'Contacto Magnético', 6),
  ('BOTON DE PANICO', 'Equipamiento', 'Botón de Pánico', 6),
  ('BOTON REMOTO', 'Equipamiento', 'Control Remoto', 6),
  ('CONTROL REMOTO', 'Equipamiento', 'Control Remoto', 6),
  ('BOTON VERDE', 'Equipamiento', 'Botón de Emergencia', 6),
  ('BOTON DE VIDA', 'Equipamiento', 'Botón de Emergencia', 6),
  ('BLUETOOTH', 'Equipamiento', 'Botón de Emergencia', 6),
  ('LLAVERO', 'Equipamiento', 'Control Remoto', 6),
  ('ROTURA', 'Equipamiento', 'Detector Rotura Vidrio', 6),
  ('VIDRIO', 'Equipamiento', 'Detector Rotura Vidrio', 6),
  ('SHOCKTEC', 'Equipamiento', 'Detector Especial', 6),
  ('ANTIVIBRACION', 'Equipamiento', 'Detector Especial', 6),
  ('SIRENA INTERIOR', 'Equipamiento', 'Sirena', 6),
  ('SIRENA EXTERIOR', 'Equipamiento', 'Sirena', 6),
  ('FLASH', 'Equipamiento', 'Sirena', 6),
  ('DETECTOR HUMO', 'Equipamiento', 'Detector Incendio', 7),
  ('DETECTOR DE HUMO', 'Equipamiento', 'Detector Incendio', 7),
  ('DETECTOR DE INCENDIO', 'Equipamiento', 'Detector Incendio', 7),
  ('DETECTOR DE CALOR', 'Equipamiento', 'Detector Incendio', 7),
  ('FOTOELECTRICO', 'Equipamiento', 'Detector Incendio', 7),
  ('TERMICO', 'Equipamiento', 'Detector Incendio', 7),
  ('BEAM', 'Equipamiento', 'Detector Incendio', 7),
  ('DIRECCIONABLE', 'Equipamiento', 'Detector Incendio', 7),
  ('OPTICO', 'Equipamiento', 'Detector Incendio', 7),
  ('2 HILOS', 'Equipamiento', 'Detector Incendio', 7),
  ('DETECTOR BOSCH', 'Equipamiento', 'Detector Incendio', 7),
  ('D7050', 'Equipamiento', 'Detector Incendio', 7),
  ('CENTRAL INCENDIO', 'Equipamiento', 'Sistema Incendio', 7),
  ('PULSADOR', 'Equipamiento', 'Sistema Incendio', 7),
  ('AVISADOR', 'Equipamiento', 'Sistema Incendio', 7),
  ('FPE-1000', 'Equipamiento', 'Sistema Incendio', 7),
  ('SIRENA DE INCENDIO', 'Equipamiento', 'Sirena Incendio', 7),
  ('STROBO', 'Equipamiento', 'Sirena Incendio', 7),
  ('BASE ', 'Equipamiento', 'Accesorio Incendio', 7),
  ('BASE DETECTOR', 'Equipamiento', 'Accesorio Incendio', 7),
  ('AEROSOL', 'Equipamiento', 'Accesorio Incendio', 7),
  ('HUMOTEST', 'Equipamiento', 'Accesorio Incendio', 7),
  ('TEMPERATURA', 'Equipamiento', 'Detector Temperatura', 7),
  ('TERMOVELOCIMETRICO', 'Equipamiento', 'Detector Temperatura', 7),
  ('SONDA', 'Equipamiento', 'Accesorio Sensor', 7),
  ('GAS', 'Equipamiento', 'Detector Gas', 8),
  ('MONOXIDO', 'Equipamiento', 'Detector Gas', 8),
  ('FUGA', 'Equipamiento', 'Detector Gas', 8),
  ('SISMICO', 'Equipamiento', 'Detector Especial', 8),
  ('METALES', 'Equipamiento', 'Detector Especial', 8),
  ('CALIDAD DEL AIRE', 'Equipamiento', 'Detector Especial', 8),
  ('COMUNICADOR', 'Equipamiento', 'Comunicador', 9),
  ('GPRS', 'Equipamiento', 'Comunicador', 9),
  ('4G', 'Equipamiento', 'Comunicador', 9),
  ('LANTRIX', 'Equipamiento', 'Comunicador', 9),
  ('IP500', 'Equipamiento', 'Comunicador', 9),
  ('NANOCOMM', 'Equipamiento', 'Comunicador', 9),
  ('RECEPTOR', 'Equipamiento', 'Receptor RF', 9),
  ('TRANSMISOR', 'Equipamiento', 'Comunicador', 9),
  ('RADIO FULL ID', 'Equipamiento', 'Comunicador', 9),
  ('DX-25', 'Equipamiento', 'Comunicador', 9),
  ('AVL', 'Equipamiento', 'Comunicador', 9),
  ('MON IP', 'Equipamiento', 'Comunicador', 9),
  ('EXPANSOR', 'Equipamiento', 'Expansor / Módulo', 10),
  ('MODULO', 'Equipamiento', 'Expansor / Módulo', 10),
  ('POPIT', 'Equipamiento', 'Expansor / Módulo', 10),
  ('RELE', 'Equipamiento', 'Expansor / Módulo', 10),
  ('CONTACTOR', 'Equipamiento', 'Módulo Potencia', 10),
  ('CONTROLADORA', 'Equipamiento', 'Control de Acceso', 11),
  ('CONTROLADOR', 'Equipamiento', 'Control de Acceso', 11),
  ('LECTORA', 'Equipamiento', 'Control de Acceso', 11),
  ('PROXIMIDAD', 'Equipamiento', 'Control de Acceso', 11),
  ('TARJETA', 'Equipamiento', 'Control de Acceso', 11),
  ('RECONOCIMIENTO FACIAL', 'Equipamiento', 'Control de Acceso', 11),
  ('TAG', 'Equipamiento', 'Control de Acceso', 11),
  ('CERRADURA', 'Equipamiento', 'Control de Acceso', 11),
  ('FUENTE', 'Infraestructura', 'Energía', 12),
  ('TRANSFORMADOR', 'Infraestructura', 'Energía', 12),
  ('BATERIA', 'Infraestructura', 'Energía', 12),
  ('UPS', 'Infraestructura', 'Energía', 12),
  ('SWITCH', 'Infraestructura', 'Redes', 12),
  ('POE', 'Infraestructura', 'Redes', 12),
  ('ROUTER', 'Infraestructura', 'Redes', 12),
  ('MESH', 'Infraestructura', 'Redes', 12),
  ('UBIQUITI', 'Infraestructura', 'Redes', 12),
  ('PATCH', 'Infraestructura', 'Redes', 12),
  ('JACK', 'Infraestructura', 'Redes', 12),
  ('FILTRO', 'Infraestructura', 'Redes', 12),
  ('BANDA ANCHA', 'Infraestructura', 'Redes', 12),
  ('CABLE', 'Infraestructura', 'Cableado', 12),
  ('UTP', 'Infraestructura', 'Cableado', 12),
  ('COAXIL', 'Infraestructura', 'Cableado', 12),
  ('ALAMBRE', 'Infraestructura', 'Cableado', 12),
  ('PORTERO', 'Infraestructura', 'Cableado', 12),
  ('BALUN', 'Infraestructura', 'Accesorio Video', 12),
  ('GABINETE', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('RACK', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('BANDEJA', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('SOPORTE', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('POSTE', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('ESTRUCTURA', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('TOTEM', 'Infraestructura', 'Gabinetes y Soportes', 12),
  ('OBRA SEGURA', 'Infraestructura', 'Obra Civil', 12),
  ('BASE DE CONCRETO', 'Infraestructura', 'Obra Civil', 12),
  ('CERCO', 'Equipamiento', 'Cerco Eléctrico', 13),
  ('ELECTRIFICADOR', 'Equipamiento', 'Cerco Eléctrico', 13),
  ('VARILLA', 'Equipamiento', 'Cerco Eléctrico', 13),
  ('INVENTARIO', 'Interno', 'Inventario', 14),
  ('NO VENTA', 'Interno', 'No Vendible', 14),
  ('CONTROL', 'Interno', 'Control Interno', 14),
  ('SIM', 'Interno', 'Comunicaciones Internas', 14),
  ('DEVOLUCION', 'Interno', 'Movimiento Interno', 14),
  ('COMODATO', 'Interno', 'Comodato', 14),
  ('PRUEBA', 'Interno', 'Artículo Prueba', 14),
  ('SIN MODELO', 'Interno', 'No Clasificado Técnico', 14)
on conflict (patron) do update set
  categoria    = excluded.categoria,
  subcategoria = excluded.subcategoria,
  prioridad    = excluded.prioridad;

-- 4. ns_articulo: clasificación --------------------------------------------
alter table public.ns_articulo
  add column if not exists categoria_producto    text,
  add column if not exists subcategoria_producto text,
  add column if not exists es_mano_obra          boolean,
  add column if not exists es_elemento           boolean;

comment on column public.ns_articulo.categoria_producto is
  'Categoría por nombre (ns_patron_categoria): Equipamiento, Servicios, Infraestructura... La calcula un trigger.';
comment on column public.ns_articulo.subcategoria_producto is
  'Subcategoría por nombre (ns_patron_categoria). La calcula un trigger.';
comment on column public.ns_articulo.es_mano_obra is
  'true si el nombre empieza con MO. La calcula un trigger.';
comment on column public.ns_articulo.es_elemento is
  'true si cuenta como elemento instalado: artículo real, no mano de obra, ni Servicios/Administrativo/Interno, ni cableado. La calcula un trigger.';

-- Mismo criterio que indicadores-api (app/fuentes/ov.py): mayúsculas, sin
-- tildes, primer patrón contenido en el nombre por prioridad y orden
-- alfabético.
create or replace function public.fn_ns_clasificar_nombre(p_nombre text,
  out categoria text, out subcategoria text)
language sql stable
set search_path = public
as $$
  select coalesce(x.categoria, 'Sin Clasificar'), coalesce(x.subcategoria, 'Sin Clasificar')
  from (select 1) uno
  left join lateral (
    select p.categoria, p.subcategoria
    from public.ns_patron_categoria p
    where strpos(
            upper(translate(coalesce(p_nombre, ''),
              'áàâäãéèêëíìîïóòôöõúùûüñçÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇ',
              'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC')),
            p.patron) > 0
    order by p.prioridad, p.patron collate "C"
    limit 1
  ) x on true
$$;

create or replace function public.fn_ns_articulo_clasificar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  select * into r from public.fn_ns_clasificar_nombre(new.nombre);
  new.categoria_producto    := r.categoria;
  new.subcategoria_producto := r.subcategoria;
  new.es_mano_obra          := coalesce(new.nombre like 'MO%', false);
  new.es_elemento           := coalesce(new.nombre, '') <> ''
    and coalesce(new.tipo, '') not in ('TaxItem', 'Discount', 'Subtotal', 'Description',
                                       'Markup', 'Payment', 'Group', 'EndGroup')
    and not new.es_mano_obra
    and r.categoria not in ('Servicios', 'Administrativo', 'Interno')
    and r.subcategoria <> 'Cableado';
  return new;
end $$;

drop trigger if exists ns_articulo_clasificar on public.ns_articulo;
create trigger ns_articulo_clasificar
  before insert or update of nombre, tipo on public.ns_articulo
  for each row execute function public.fn_ns_articulo_clasificar();

-- Clasifica el catálogo que ya está cargado.
update public.ns_articulo set nombre = nombre;

-- Si cambian los patrones, se reclasifica todo el catálogo.
create or replace function public.fn_ns_reclasificar_articulos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ns_articulo set nombre = nombre;
  return null;
end $$;

drop trigger if exists ns_patron_categoria_reclasificar on public.ns_patron_categoria;
create trigger ns_patron_categoria_reclasificar
  after insert or update or delete on public.ns_patron_categoria
  for each statement execute function public.fn_ns_reclasificar_articulos();

revoke all on function public.fn_ns_articulo_clasificar() from public, anon, authenticated;
revoke all on function public.fn_ns_reclasificar_articulos() from public, anon, authenticated;

-- 5. RLS de las tablas comunes ----------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['ns_sincronizacion','ns_articulo','ns_articulo_precio',
                           'ns_transaccion','ns_transaccion_linea','ns_patron_categoria']
  loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists "%s: ver con permiso de seccion" on public.%I', t, t);
    execute format('create policy "%s: ver con permiso de seccion" on public.%I for select using ((select auth.role()) = ''authenticated'' and ((select fn_tiene_permiso(''datos-comunes'', ''ver'')) or (select fn_tiene_permiso(''informes-mkt'', ''ver''))))', t, t);

    execute format('drop policy if exists "%s: crear con permiso de seccion" on public.%I', t, t);
    execute format('create policy "%s: crear con permiso de seccion" on public.%I for insert with check ((select fn_tiene_permiso(''datos-comunes'', ''editar'')) or (select fn_tiene_permiso(''informes-mkt'', ''editar'')))', t, t);

    execute format('drop policy if exists "%s: actualizar con permiso de seccion" on public.%I', t, t);
    execute format('create policy "%s: actualizar con permiso de seccion" on public.%I for update using ((select fn_tiene_permiso(''datos-comunes'', ''editar'')) or (select fn_tiene_permiso(''informes-mkt'', ''editar''))) with check ((select fn_tiene_permiso(''datos-comunes'', ''editar'')) or (select fn_tiene_permiso(''informes-mkt'', ''editar'')))', t, t);

    execute format('drop policy if exists "%s: borrar con permiso de seccion" on public.%I', t, t);
    execute format('create policy "%s: borrar con permiso de seccion" on public.%I for delete using ((select fn_tiene_permiso(''datos-comunes'', ''editar'')) or (select fn_tiene_permiso(''informes-mkt'', ''editar'')))', t, t);

    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant execute on function public.fn_ns_clasificar_nombre(text) to authenticated;

select public.fn_registrar_migracion('20261223_1600_datos_comunes_base.sql',
  'Fase 2 (2b): sección datos-comunes, columnas nuevas de ns_transaccion y clasificación de artículos');

commit;

notify pgrst, 'reload schema';
