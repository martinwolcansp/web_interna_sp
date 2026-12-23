/**
 * config.js — Direcciones de cada ambiente (producción y desarrollo).
 *
 * Es el único lugar del sitio donde están las URLs de Supabase y de los
 * servicios. El mismo archivo se usa en los dos ambientes: elige la
 * configuración según la dirección desde la que se abrió la web.
 *
 *   - Producción:  se abre desde un dominio de HOSTS_PRODUCCION.
 *   - Desarrollo:  cualquier otro dominio (portaldesarrollo, localhost...).
 *
 * Desarrollo es el valor por defecto a propósito: si la web se abre desde
 * una dirección desconocida, nunca termina escribiendo en producción.
 *
 * Tiene que cargarse antes que js/supabase-client.js y que cualquier
 * script que use window.SP_CONFIG.
 *
 * Si producción se publica con otro dominio, agregarlo a HOSTS_PRODUCCION.
 */
(function () {
  'use strict';

  var HOSTS_PRODUCCION = ['portal.blogdns.com', '200.5.196.50', '20.0.20.138'];

  var AMBIENTES = {
    produccion: {
      nombre: 'produccion',
      webOrigin: 'https://portal.blogdns.com',
      supabaseUrl: 'https://supabase.200.5.196.50.sslip.io',
      supabaseAnonKey: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJzdXBhYmFzZSIsImlhdCI6MTc4NjM4MTA4MCwiZXhwIjo0OTQyMDU0NjgwLCJyb2xlIjoiYW5vbiJ9.eaoMMz2s1LH_YHn2qHfOV4eKbIHxjdcwUfpd_maoxZc',
      clientesApiUrl: 'https://clientes-api.200.5.196.50.sslip.io',
      informeMktApiUrl: 'https://informe-mkt-api.200.5.196.50.sslip.io',
      indicadoresApiUrl: 'https://indicadores-api.200.5.196.50.sslip.io',
      datosComunesApiUrl: 'https://datos-comunes-api.200.5.196.50.sslip.io',
      integracionSyncApiUrl: 'https://ghl-ns-opportunities.blogdns.com'
    },
    desarrollo: {
      nombre: 'desarrollo',
      webOrigin: 'https://portaldesarrollo.blogdns.com',
      supabaseUrl: 'https://supabase.200.5.196.51.sslip.io',
      // Anon key propia del Supabase de desarrollo (claves regeneradas el 22/12/2026).
      supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk3OTY0Njk1LCJleHAiOjIxMTMzMjQ2OTV9.prE123f_rYpXs_f4egUU0FhKPZZuq2TS9ghg5JTga8g',
      clientesApiUrl: 'https://clientes-api.200.5.196.51.sslip.io',
      informeMktApiUrl: 'https://informe-mkt-api.200.5.196.51.sslip.io',
      indicadoresApiUrl: 'https://indicadores-api.200.5.196.51.sslip.io',
      datosComunesApiUrl: 'https://datos-comunes-api.200.5.196.51.sslip.io',
      // Los servicios de la integración NetSuite <-> GHL no corren en
      // desarrollo: vacío para que la consola no llame a producción.
      integracionSyncApiUrl: ''
    }
  };

  var esProduccion = HOSTS_PRODUCCION.indexOf(window.location.hostname) !== -1;
  window.SP_CONFIG = Object.freeze(esProduccion ? AMBIENTES.produccion : AMBIENTES.desarrollo);
})();
