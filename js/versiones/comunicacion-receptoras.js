/**
 * versiones/comunicacion-receptoras.js — Receptoras disponibles dentro
 * del mosaico "Comunicación Receptoras".
 *
 * A diferencia de mapa-v*.js / informes-mkt.js (que versionan UN mismo
 * informe en el tiempo), acá cada entrada es una receptora/marca
 * DISTINTA, cada una con su propio informe autocontenido y permanente
 * (no se reemplaza mes a mes, salvo que la propia receptora pase a
 * actualizarse periódicamente — ver notas en cada informe).
 *
 * pages/comunicacion-receptoras.html (la vista general) lee este
 * arreglo para armar tanto las tarjetas por receptora como el resumen
 * general de arriba (KPIs + distribución de señales), que se recalcula
 * solo a partir de estos datos — no hace falta tocar el resumen a mano
 * al agregar una receptora.
 *
 * Para agregar una receptora nueva:
 *
 *   1. Soltar su informe en pages/comunicacion-receptoras/<id>/informe.html
 *   2. Crear pages/comunicacion-receptoras/<id>.html (copiar bosch.html
 *      o nanocomm.html como plantilla y cambiar el título/breadcrumb/src).
 *   3. Agregar UNA entrada acá con sus datos básicos: los mismos números
 *      que ya se muestran arriba del informe (clientes, señales, período)
 *      más el desglose por categoría (cat_counts), que también se
 *      muestra dentro de cada informe individual ("Señales por tipo de
 *      evento") — mismas 8 claves siempre, para que el resumen general
 *      sea comparable entre receptoras. Sumar también bykom_subreceptoras
 *      (cantidad de sub-receptoras en las que ByKom separa esta marca,
 *      por ejemplo DX = 3 [Radio/Internet/Receptora]) — se usa para la
 *      aclaración debajo del KPI de "receptoras cargadas" en el resumen
 *      general. Opcionalmente sumar también sin_senal (clientes sin
 *      señal en los últimos 3+ días contra el corte del propio período
 *      de esa receptora) para que aparezca en el bloque "Clientes sin
 *      señal reciente" del resumen general — si no está presente,
 *      esa receptora simplemente no aparece en ese bloque.
 *
 * No hace falta tocar las demás receptoras ni ningún otro archivo del
 * sitio (el mosaico y sus permisos no cambian, ya que todas viven bajo
 * la misma sección 'comunicacion-receptoras').
 */

'use strict';

/* Actualizado al 14/12/2026 con datos de noviembre 2026 (01/11–30/11) para
   todas las receptoras excepto AJAX Traslator Pro, que sigue con agosto
   porque no hubo export de noviembre. Bosch D6600 sólo incluye Bosch 1.
   Versión anterior (agosto): comunicacion-receptoras-2026-08.js.bak */

window.COMUNICACION_RECEPTORAS = [
  {
    id: 'bosch',
    nombre: 'Bosch D6600',
    via: 'Vía telefónica',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 1782,
    senales: 133128,
    href: 'comunicacion-receptoras/bosch.html',
    bykom_subreceptoras: 1,
    sin_senal: 65,
    cat_counts: {
      apertura_cierre: 49868,
      test: 49740,
      anulacion: 25845,
      alarma: 2625,
      restauracion: 1263,
      falla_energia: 2723,
      falla_comunicacion: 948,
      otros: 116,
    },
  },
  {
    id: 'nanocomm',
    nombre: 'Nanocomm',
    via: 'Vía GPRS/IP',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 67,
    senales: 4217,
    href: 'comunicacion-receptoras/nanocomm.html',
    bykom_subreceptoras: 1,
    sin_senal: 0,
    cat_counts: {
      apertura_cierre: 2109,
      test: 1768,
      anulacion: 2,
      alarma: 75,
      restauracion: 56,
      falla_energia: 121,
      falla_comunicacion: 86,
      otros: 0,
    },
  },
  {
    id: 'dx',
    nombre: 'DX',
    via: 'Vía telefónica (Radio, Internet y Receptora)',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 1687,
    senales: 943836,
    href: 'comunicacion-receptoras/dx.html',
    bykom_subreceptoras: 3,
    sin_senal: 97,
    cat_counts: {
      apertura_cierre: 178799,
      test: 613516,
      anulacion: 120585,
      alarma: 4197,
      restauracion: 8816,
      falla_energia: 14116,
      falla_comunicacion: 2327,
      otros: 1480,
    },
  },
  {
    id: 'garnet',
    nombre: 'Garnet',
    via: 'Vía GPRS/IP (3G/4G, WiFi y Botón)',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 4159,
    senales: 1923211,
    href: 'comunicacion-receptoras/garnet.html',
    bykom_subreceptoras: 5,
    sin_senal: 57,
    cat_counts: {
      apertura_cierre: 727227,
      test: 234292,
      anulacion: 372748,
      alarma: 28061,
      restauracion: 440979,
      falla_energia: 11634,
      falla_comunicacion: 100753,
      otros: 7517,
    },
  },
  {
    id: 'siap',
    nombre: 'SIAip',
    via: 'Vía GPRS/IP (4G y WiFi)',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 3302,
    senales: 1483259,
    href: 'comunicacion-receptoras/siap.html',
    bykom_subreceptoras: 2,
    sin_senal: 22,
    cat_counts: {
      apertura_cierre: 286271,
      test: 923020,
      anulacion: 176022,
      alarma: 23520,
      restauracion: 40581,
      falla_energia: 13475,
      falla_comunicacion: 4433,
      otros: 15937,
    },
  },
  {
    id: 'ajax',
    nombre: 'AJAX Traslator Pro',
    via: 'Vía GPRS/IP',
    periodo: '01/08/2026 – 31/08/2026',
    clientes: 237,
    senales: 39832,
    href: 'comunicacion-receptoras/ajax.html',
    bykom_subreceptoras: 1,
    sin_senal: 23,
    cat_counts: {
      apertura_cierre: 28920,
      test: 0,
      anulacion: 27,
      alarma: 2877,
      restauracion: 3881,
      falla_energia: 1417,
      falla_comunicacion: 2197,
      otros: 513,
    },
  },
  {
    id: 'hik',
    nombre: 'HIK-IP RECEIVER PRO',
    via: 'Vía GPRS/IP',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 191,
    senales: 37073,
    href: 'comunicacion-receptoras/hik.html',
    bykom_subreceptoras: 1,
    sin_senal: 86,
    cat_counts: {
      apertura_cierre: 22619,
      test: 46,
      anulacion: 1023,
      alarma: 3303,
      restauracion: 3753,
      falla_energia: 4333,
      falla_comunicacion: 1569,
      otros: 427,
    },
  },
  {
    id: 'electronic1',
    nombre: 'Electronic Line 1',
    via: 'Vía GPRS/IP',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 50,
    senales: 19379,
    href: 'comunicacion-receptoras/electronic1.html',
    bykom_subreceptoras: 1,
    sin_senal: 11,
    cat_counts: {
      apertura_cierre: 1629,
      test: 17176,
      anulacion: 13,
      alarma: 265,
      restauracion: 0,
      falla_energia: 128,
      falla_comunicacion: 12,
      otros: 156,
    },
  },
  {
    id: 'inim',
    nombre: 'INIM',
    via: 'Vía GPRS/IP',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 3,
    senales: 87,
    href: 'comunicacion-receptoras/inim.html',
    bykom_subreceptoras: 1,
    sin_senal: 0,
    cat_counts: {
      apertura_cierre: 0,
      test: 0,
      anulacion: 0,
      alarma: 0,
      restauracion: 2,
      falla_energia: 10,
      falla_comunicacion: 20,
      otros: 55,
    },
  },
  {
    id: 'dahua',
    nombre: 'Dahua IP IoT',
    via: 'Vía GPRS/IP',
    periodo: '01/11/2026 – 30/11/2026',
    clientes: 2,
    senales: 47,
    href: 'comunicacion-receptoras/dahua.html',
    bykom_subreceptoras: 1,
    sin_senal: 0,
    cat_counts: {
      apertura_cierre: 0,
      test: 30,
      anulacion: 0,
      alarma: 2,
      restauracion: 2,
      falla_energia: 0,
      falla_comunicacion: 13,
      otros: 0,
    },
  },
];
