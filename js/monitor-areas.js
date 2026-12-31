/* ============================================================
   monitor-areas.js — Mosaico "Seguimiento de Transacciones Operativas".

   pages/monitor-areas.html: un mosaico por área (solo las que el
   usuario puede ver). Cada área tiene su propia sección de permisos.
   La seguridad real la dan las políticas RLS de las tablas de cada
   monitor.

   Para sumar un área: agregar una entrada a MONITOR_AREAS, dar de
   alta su sección (ver supabase/20261230_1600_monitor_areas.sql) y
   crear su página. Sin href, el mosaico se muestra "En preparación" y
   no se puede abrir.
   ============================================================ */

'use strict';

const MONITOR_AREAS = [
  {
    label: 'Comercial',
    // Conserva la sección original: la usan las políticas RLS, los
    // servicios de la integración y los permisos ya asignados.
    seccion: 'integracion-ghl-ns',
    href: 'integracion-ghl-ns.html',
    icono: 'ti-briefcase',
    descripcion: 'Contactos, oportunidades y presupuestos entre GHL y NetSuite: auditoría, eventos en vivo y consola.',
  },
  {
    label: 'Nuevos Clientes',
    seccion: 'monitor-nuevos-clientes',
    href: null,
    icono: 'ti-user-plus',
    descripcion: 'Monitor del área Nuevos Clientes.',
  },
];

function monitorEsc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function monitorTarjeta(a) {
  const contenido = `
      <div class="home-card__icon" aria-hidden="true"><i class="ti ${monitorEsc(a.icono)}"></i></div>
      <div>
        <div class="home-card__name">${monitorEsc(a.label)}</div>
        <p class="home-card__desc">${monitorEsc(a.descripcion)}</p>
      </div>`;
  return a.href
    ? `<a class="home-card" href="${monitorEsc(a.href)}">${contenido}
      <span class="home-card__badge home-card__badge--new">Disponible</span>
    </a>`
    : `<div class="home-card home-card--disabled">${contenido}
      <span class="home-card__badge">En preparación</span>
    </div>`;
}

// Se arma una sola vez ('sp:auth-ready' se repite ante cada cambio de sesión).
let _monitorArmado = false;
document.addEventListener('sp:auth-ready', async (e) => {
  const grid = document.getElementById('monitor-grid');
  if (!grid || _monitorArmado || !e.detail.session || !window.supabaseClient) return;
  _monitorArmado = true;

  const permisos = await Promise.all(MONITOR_AREAS.map(a =>
    window.supabaseClient.rpc('fn_tiene_permiso', { p_seccion_id: a.seccion, p_nivel: 'ver' })
  ));
  const visibles = MONITOR_AREAS.filter((a, i) => permisos[i] && permisos[i].data === true);

  document.getElementById('monitor-cargando').hidden = true;
  if (visibles.length === 0) {
    document.getElementById('monitor-vacio').hidden = false;
    return;
  }
  grid.innerHTML = visibles.map(monitorTarjeta).join('');
});
