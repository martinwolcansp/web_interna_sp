/**
 * preview.js — Vistas previas del rediseño UX/UI (solo desarrollo).
 *
 * Lo carga components/header/header.js únicamente cuando la vista previa
 * está activa (botón "Ver propuesta UX v2" o ?ux=v2) y el ambiente es
 * desarrollo. No cambia el HTML de las páginas en el repo: arma todo en el
 * navegador, encima de lo que ya existe.
 *
 *   1. Menú global por grupos, filtrado por los permisos del usuario.
 *   2. Buscador (Ctrl+K o "/"): secciones, páginas internas y fichas.
 *   3. Home agrupado por tema + "Visitados recientemente".
 *   4. Aviso en cada receptora con enlace a la plantilla de informe.
 */
(function uxPreview() {
  'use strict';

  if (window.__spUxPreview) return;
  window.__spUxPreview = true;

  // ── Mapa del sitio ────────────────────────────────────────────────
  // s = id de la sección (tabla secciones) que da permiso para verla.
  const GRUPOS = [
    {
      id: 'comercial', label: 'Comercial', items: [
        { s: 'mapa-servicios', label: 'Mapa de Servicios', href: '/pages/mapa-servicios.html', desc: 'Servicios por segmento, transversales y glosario', icon: 'ti-map-2' },
        { s: 'sector-comunicaciones', label: 'Sector Comunicaciones', href: '/pages/sector-comunicaciones.html', desc: 'Piloto de migración a comodato', icon: 'ti-antenna' },
        { s: 'clientes-activos', label: 'Clientes activos', href: '/pages/clientes-activos.html', desc: 'Base de clientes, bajas y segmentación', icon: 'ti-users-group' },
        { s: 'informes-mkt', label: 'Informes de MKT', href: '/pages/informes-mkt.html', desc: 'Informe mensual de ventas y orígenes', icon: 'ti-report-analytics' },
        { s: 'comisiones', label: 'Comisiones', href: '/pages/comisiones.html', desc: 'Comisiones de vendedores', icon: 'ti-coin' }
      ]
    },
    {
      id: 'operaciones', label: 'Operaciones', items: [
        { s: 'comunicacion-receptoras', label: 'Comunicación Receptoras', href: '/pages/comunicacion-receptoras.html', desc: 'Señales y clientes por receptora', icon: 'ti-phone-call' },
        { s: 'procesos-operativos', label: 'Procesos Operativos', href: '/pages/procesos-operativos.html', desc: 'Diagramas BPMN, documentos y minutas', icon: 'ti-sitemap' },
        { s: 'indicadores-area', label: 'Indicadores por Área', href: '/pages/indicadores-area.html', desc: 'Posventa, instalaciones, servicio técnico', icon: 'ti-chart-bar' }
      ]
    },
    {
      id: 'integraciones', label: 'Integraciones', items: [
        { s: 'integracion-ghl-ns', label: 'Integración NetSuite ↔ GHL', href: '/pages/integracion-ghl-ns.html', desc: 'Contactos y oportunidades sincronizados', icon: 'ti-plug-connected' }
      ]
    },
    {
      id: 'organizacion', label: 'Organización', items: [
        { s: 'organigrama', label: 'Directorio de Áreas', href: '/pages/organigrama.html', desc: 'Organigrama y responsables por área', icon: 'ti-users' }
      ]
    }
  ];

  // Páginas internas que también encuentra el buscador.
  const RECEPTORAS = [
    ['ajax', 'AJAX Traslator Pro'], ['bosch', 'Bosch D6600'], ['dahua', 'Dahua IP IoT'], ['dx', 'DX'],
    ['electronic1', 'Electronic Line 1'], ['garnet', 'Garnet'], ['hik', 'HIK-IP Receiver Pro'],
    ['inim', 'INIM'], ['nanocomm', 'Nanocomm'], ['siap', 'SIAip']
  ];
  const PAGINAS = [
    { s: 'mapa-servicios', label: 'Servicios por segmento', donde: 'Mapa de Servicios', href: '/pages/mapa-servicios-catalogo.html' },
    { s: 'mapa-servicios', label: 'Servicios transversales', donde: 'Mapa de Servicios', href: '/pages/mapa-servicios-transversales.html' },
    { s: 'mapa-servicios', label: 'Glosario', donde: 'Mapa de Servicios', href: '/pages/mapa-servicios-glosario.html' },
    { s: 'sector-comunicaciones', label: 'Eje 1 — Unidad de negocio', donde: 'Sector Comunicaciones', href: '/pages/sector-comunicaciones-eje1.html' },
    { s: 'sector-comunicaciones', label: 'Eje 2 — Procesos', donde: 'Sector Comunicaciones', href: '/pages/sector-comunicaciones-eje2.html' },
    { s: 'comunicacion-receptoras', label: 'Informe general de receptoras', donde: 'Comunicación Receptoras', href: '/pages/comunicacion-receptoras/general.html' },
    { s: 'comunicacion-receptoras', label: 'Incomunicados', donde: 'Comunicación Receptoras', href: '/pages/comunicacion-receptoras/incomunicados.html' },
    { s: 'clientes-activos', label: 'Clientes activos + contactos', donde: 'Clientes activos', href: '/pages/clientes-activos.html#contactos' },
    { s: 'clientes-activos', label: 'Segmentación de clientes', donde: 'Clientes activos', href: '/pages/clientes-activos.html#segmentacion' },
    { s: 'clientes-activos', label: 'Análisis de bajas', donde: 'Clientes activos', href: '/pages/clientes-activos.html#bajas' },
    { s: 'clientes-activos', label: 'Consultas sin compra', donde: 'Clientes activos', href: '/pages/clientes-activos.html#sin-compra' },
    { s: 'indicadores-area', label: 'Indicadores de Posventa', donde: 'Indicadores por Área', href: '/pages/indicadores-area/area.html?id=posventa' },
    { s: 'indicadores-area', label: 'Indicadores de Instalaciones', donde: 'Indicadores por Área', href: '/pages/indicadores-area/area.html?id=instalaciones' },
    { s: 'indicadores-area', label: 'Indicadores de Servicio Técnico', donde: 'Indicadores por Área', href: '/pages/indicadores-area/area.html?id=servicio-tecnico' },
    { s: 'indicadores-area', label: 'Indicadores de Ampliaciones', donde: 'Indicadores por Área', href: '/pages/indicadores-area/area.html?id=ampliaciones' }
  ].concat(RECEPTORAS.map(([id, nombre]) => ({
    s: 'comunicacion-receptoras', label: 'Receptora ' + nombre, donde: 'Comunicación Receptoras',
    href: '/pages/comunicacion-receptoras/' + id + '.html'
  })));

  // Mosaicos del home que no están en el menú (próximamente).
  const HOME_PROXIMAMENTE = 'Próximamente';

  // ── Utilidades ────────────────────────────────────────────────────
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function leerLS(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function guardarLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }

  // ── Permisos: qué secciones ve el usuario ─────────────────────────
  // Devuelve null si no hay sesión, o un Set con los ids visibles.
  let permisosPromesa = null;
  function cargarPermisos() {
    if (permisosPromesa) return permisosPromesa;
    permisosPromesa = (async () => {
      const sb = window.supabaseClient;
      if (!sb) return null;
      try {
        const { data: ses } = await sb.auth.getSession();
        const user = ses && ses.session && ses.session.user;
        if (!user) return null;
        const { data: perfil } = await sb.from('perfiles').select('es_superadmin, activo').eq('id', user.id).single();
        if (perfil && perfil.es_superadmin) return 'todas';
        if (!perfil || !perfil.activo) return new Set();
        const { data, error } = await sb.rpc('fn_mis_secciones_visibles');
        if (error) return new Set();
        return new Set((data || []).map(s => s.id));
      } catch (e) {
        console.warn('[ux-preview] no se pudieron leer los permisos', e);
        return null;
      }
    })();
    return permisosPromesa;
  }
  const puedeVer = (permisos, s) => permisos === 'todas' || (permisos instanceof Set && permisos.has(s));

  // ── Recientes ─────────────────────────────────────────────────────
  const CLAVE_RECIENTES = 'sp-ux-recientes';
  function registrarVisita() {
    const ruta = location.pathname;
    if (ruta === '/' || ruta.endsWith('/index.html') || ruta.startsWith('/ux/')) return;
    const titulo = (document.title || '').split(' — ')[0].split(' | ')[0].trim();
    if (!titulo) return;
    const url = ruta + location.search + location.hash;
    const lista = leerLS(CLAVE_RECIENTES, []).filter(r => r.u !== url);
    lista.unshift({ t: titulo, u: url, f: Date.now() });
    guardarLS(CLAVE_RECIENTES, lista.slice(0, 8));
  }

  // ── 1. Menú global ────────────────────────────────────────────────
  function grupoActivo() {
    const ruta = location.pathname;
    for (const g of GRUPOS) {
      for (const it of g.items) {
        const base = it.href.replace(/\.html.*$/, '');
        if (ruta.startsWith(base)) return { g: g.id, s: it.s };
      }
    }
    return null;
  }

  function armarMenu() {
    const header = document.querySelector('.site-header');
    if (!header || document.querySelector('.uxp-nav')) return;

    const activo = grupoActivo();
    const nav = document.createElement('nav');
    nav.className = 'uxp-nav';
    nav.setAttribute('aria-label', 'Secciones del portal');
    nav.innerHTML = `
      <div class="uxp-nav__inner">
        <a class="uxp-nav__link${location.pathname === '/' || location.pathname.endsWith('/index.html') ? ' is-active' : ''}" href="/index.html">Inicio</a>
        ${GRUPOS.map(g => `
          <div class="uxp-nav__group" data-grupo="${g.id}">
            <button type="button" class="uxp-nav__link${activo && activo.g === g.id ? ' is-active' : ''}" aria-expanded="false" aria-haspopup="true">
              ${esc(g.label)} <i class="ti ti-chevron-down" aria-hidden="true"></i>
            </button>
            <div class="uxp-nav__menu" role="menu" hidden>
              ${g.items.map(it => `
                <a class="uxp-nav__item${activo && activo.s === it.s ? ' is-current' : ''}" role="menuitem" href="${it.href}" data-seccion="${it.s}">
                  <i class="ti ${it.icon}" aria-hidden="true"></i>
                  <span><span class="uxp-nav__item-label">${esc(it.label)}</span><span class="uxp-nav__item-desc">${esc(it.desc)}</span></span>
                </a>`).join('')}
            </div>
          </div>`).join('')}
        <button type="button" class="uxp-search-btn" aria-label="Buscar en el portal">
          <i class="ti ti-search" aria-hidden="true"></i><span>Buscar…</span><kbd>Ctrl K</kbd>
        </button>
      </div>`;
    header.insertAdjacentElement('afterend', nav);

    // Abrir y cerrar menús
    const cerrarTodos = except => nav.querySelectorAll('.uxp-nav__group').forEach(gr => {
      if (gr === except) return;
      gr.querySelector('.uxp-nav__menu').hidden = true;
      gr.querySelector('button').setAttribute('aria-expanded', 'false');
    });
    nav.querySelectorAll('.uxp-nav__group').forEach(gr => {
      const btn = gr.querySelector('button');
      const menu = gr.querySelector('.uxp-nav__menu');
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        const abrir = menu.hidden;
        cerrarTodos(gr);
        menu.hidden = !abrir;
        btn.setAttribute('aria-expanded', String(abrir));
        if (abrir) { const primero = menu.querySelector('a:not([hidden])'); if (primero) primero.focus(); }
      });
      menu.addEventListener('keydown', ev => {
        const items = [...menu.querySelectorAll('a:not([hidden])')];
        const i = items.indexOf(document.activeElement);
        if (ev.key === 'ArrowDown') { ev.preventDefault(); (items[i + 1] || items[0]).focus(); }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
        if (ev.key === 'Escape') { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
      });
    });
    document.addEventListener('click', () => cerrarTodos(null));

    nav.querySelector('.uxp-search-btn').addEventListener('click', abrirBuscador);

    // Filtrar por permisos
    cargarPermisos().then(permisos => {
      nav.querySelectorAll('.uxp-nav__group').forEach(gr => {
        let visibles = 0;
        gr.querySelectorAll('.uxp-nav__item').forEach(a => {
          const ok = puedeVer(permisos, a.dataset.seccion);
          a.hidden = !ok;
          if (ok) visibles++;
        });
        gr.hidden = visibles === 0;
      });
      if (permisos === null) nav.classList.add('uxp-nav--sin-sesion');
    });
  }

  // ── 2. Buscador ───────────────────────────────────────────────────
  let dialogo = null;
  let indice = null;

  async function armarIndice() {
    if (indice) return indice;
    const permisos = await cargarPermisos();
    const lista = [];
    GRUPOS.forEach(g => g.items.forEach(it => {
      if (puedeVer(permisos, it.s)) lista.push({ tipo: 'Sección', label: it.label, donde: g.label, href: it.href, icon: it.icon });
    }));
    PAGINAS.forEach(p => {
      if (puedeVer(permisos, p.s)) lista.push({ tipo: 'Página', label: p.label, donde: p.donde, href: p.href, icon: 'ti-file' });
    });
    if (permisos !== null && window.supabaseClient) {
      try {
        const { data } = await window.supabaseClient.from('fichas').select('id, nombre, seccion_id').order('nombre');
        (data || []).forEach(f => {
          const href = f.seccion_id === 'mapa-servicios'
            ? '/pages/mapa-servicios-catalogo.html#ficha=' + encodeURIComponent(f.id)
            : '/pages/sector-comunicaciones.html';
          lista.push({ tipo: 'Ficha', label: f.nombre, donde: f.seccion_id === 'mapa-servicios' ? 'Mapa de Servicios' : 'Sector Comunicaciones', href, icon: 'ti-file-text' });
        });
      } catch (e) { /* sin fichas: el resto del índice sirve igual */ }
    }
    if (document.querySelector('.auth-admin-link')) {
      lista.push({ tipo: 'Página', label: 'Panel de administración', donde: 'Administración', href: '/pages/panel-admin.html', icon: 'ti-settings' });
    }
    indice = lista.map(x => Object.assign(x, { _n: norm(x.label + ' ' + x.donde) }));
    return indice;
  }

  function armarDialogo() {
    dialogo = document.createElement('dialog');
    dialogo.className = 'uxp-search';
    dialogo.setAttribute('aria-label', 'Buscar en el portal');
    dialogo.innerHTML = `
      <div class="uxp-search__box">
        <i class="ti ti-search" aria-hidden="true"></i>
        <input type="search" class="uxp-search__input" placeholder="Buscar secciones, informes, fichas…" autocomplete="off" aria-label="Buscar">
        <kbd>Esc</kbd>
      </div>
      <ul class="uxp-search__results" role="listbox"></ul>
      <p class="uxp-search__hint">↑ ↓ para moverse · Enter para abrir</p>`;
    document.body.appendChild(dialogo);

    const input = dialogo.querySelector('input');
    const ul = dialogo.querySelector('ul');
    let sel = 0;
    let actuales = [];

    function pintar() {
      const q = norm(input.value.trim());
      const terminos = q.split(/\s+/).filter(Boolean);
      actuales = (indice || []).filter(x => terminos.every(t => x._n.includes(t)));
      if (!q) {
        const recientes = leerLS(CLAVE_RECIENTES, []).slice(0, 5).map(r => ({ tipo: 'Reciente', label: r.t, donde: '', href: r.u, icon: 'ti-history' }));
        actuales = recientes.concat(actuales.filter(x => x.tipo === 'Sección'));
      }
      actuales = actuales.slice(0, 12);
      sel = Math.min(sel, Math.max(actuales.length - 1, 0));
      ul.innerHTML = actuales.length
        ? actuales.map((x, i) => `
          <li role="option" aria-selected="${i === sel}" class="uxp-search__item${i === sel ? ' is-sel' : ''}" data-i="${i}">
            <i class="ti ${x.icon}" aria-hidden="true"></i>
            <span class="uxp-search__label">${esc(x.label)}</span>
            <span class="uxp-search__meta">${esc(x.donde ? x.tipo + ' · ' + x.donde : x.tipo)}</span>
          </li>`).join('')
        : `<li class="uxp-search__empty">Sin resultados para “${esc(input.value)}”.</li>`;
    }
    function ir(i) { const x = actuales[i]; if (x) location.href = x.href; }

    input.addEventListener('input', () => { sel = 0; pintar(); });
    input.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); sel = Math.min(sel + 1, actuales.length - 1); pintar(); }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); sel = Math.max(sel - 1, 0); pintar(); }
      if (ev.key === 'Enter') { ev.preventDefault(); ir(sel); }
    });
    ul.addEventListener('click', ev => { const li = ev.target.closest('[data-i]'); if (li) ir(Number(li.dataset.i)); });
    dialogo.addEventListener('click', ev => { if (ev.target === dialogo) dialogo.close(); });
    dialogo._pintar = pintar;
  }

  async function abrirBuscador() {
    if (!dialogo) armarDialogo();
    dialogo.showModal();
    const input = dialogo.querySelector('input');
    input.value = '';
    dialogo.querySelector('ul').innerHTML = '<li class="uxp-search__empty">Cargando…</li>';
    input.focus();
    await armarIndice();
    dialogo._pintar();
  }

  document.addEventListener('keydown', ev => {
    const enCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName) || (document.activeElement && document.activeElement.isContentEditable);
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); abrirBuscador(); }
    else if (ev.key === '/' && !enCampo) { ev.preventDefault(); abrirBuscador(); }
  });

  // Abrir una ficha desde el buscador (#ficha=<id> en el catálogo)
  function abrirFichaDesdeHash() {
    const m = location.hash.match(/^#ficha=(.+)$/);
    if (!m || typeof window.openFicha !== 'function') return;
    const id = decodeURIComponent(m[1]);
    Promise.resolve(window.SP_FICHAS_READY).then(() => window.openFicha(id)).catch(() => {});
  }

  // ── 3. Home agrupado + recientes ──────────────────────────────────
  function agruparHome() {
    const wrap = document.getElementById('mosaicos-wrap');
    const gridOriginal = wrap && wrap.querySelector('.home-grid');
    if (!gridOriginal || wrap.querySelector('.uxp-home-group')) return;

    const contenedor = document.createElement('div');
    contenedor.className = 'uxp-home-groups';
    const bloques = [];

    GRUPOS.forEach(g => {
      const cards = g.items.map(it => gridOriginal.querySelector(`.home-card[data-seccion-id="${it.s}"]`)).filter(Boolean);
      if (!cards.length) return;
      bloques.push(crearBloque(g.label, cards));
    });
    const proximamente = [...gridOriginal.querySelectorAll('.home-card--disabled')];
    if (proximamente.length) bloques.push(crearBloque(HOME_PROXIMAMENTE, proximamente));
    const sueltas = [...gridOriginal.querySelectorAll('.home-card')];
    if (sueltas.length) bloques.push(crearBloque('Otras', sueltas));

    bloques.forEach(b => contenedor.appendChild(b.el));
    gridOriginal.insertAdjacentElement('beforebegin', contenedor);
    gridOriginal.classList.add('uxp-home-grid-original');

    const etiqueta = wrap.querySelector('.home-section-label');
    if (etiqueta) etiqueta.textContent = 'Secciones';

    // home.js oculta los mosaicos sin permiso con style.display: un grupo
    // sin mosaicos visibles se oculta entero.
    const actualizar = () => bloques.forEach(b => {
      b.el.hidden = !b.cards.some(c => c.style.display !== 'none');
    });
    const obs = new MutationObserver(actualizar);
    bloques.forEach(b => b.cards.forEach(c => obs.observe(c, { attributes: true, attributeFilter: ['style'] })));
    actualizar();
  }

  function crearBloque(label, cards) {
    const el = document.createElement('section');
    el.className = 'uxp-home-group';
    el.innerHTML = `<h2 class="uxp-home-group__title">${esc(label)}</h2><div class="home-grid"></div>`;
    const grid = el.querySelector('.home-grid');
    cards.forEach(c => grid.appendChild(c));
    return { el, cards };
  }

  function recientesHome() {
    const hero = document.querySelector('.home-hero');
    if (!hero || document.querySelector('.uxp-recientes')) return;
    const lista = leerLS(CLAVE_RECIENTES, []).slice(0, 6);
    const sec = document.createElement('section');
    sec.className = 'uxp-recientes';
    sec.setAttribute('aria-label', 'Visitados recientemente');
    sec.innerHTML = `<h2 class="uxp-home-group__title">Visitados recientemente</h2>` + (lista.length
      ? `<div class="uxp-recientes__list">${lista.map(r => `<a class="uxp-chip" href="${esc(r.u)}"><i class="ti ti-history" aria-hidden="true"></i>${esc(r.t)}</a>`).join('')}</div>`
      : `<p class="uxp-recientes__empty">Las páginas que visites van a aparecer acá para volver rápido.</p>`);
    hero.insertAdjacentElement('afterend', sec);
    cargarPermisos().then(p => { if (p === null) sec.hidden = true; });
  }

  // ── 4. Receptoras: la página muestra el informe con la plantilla ───
  // En las 9 receptoras con el formato de datos común, el iframe pasa a
  // cargar la plantilla (modo embebido) en lugar del informe original.
  // Un enlace permite volver al informe original en esa misma página.
  function plantillaEnReceptora() {
    const m = location.pathname.match(/^\/pages\/comunicacion-receptoras\/([a-z0-9]+)\.html$/);
    const conPlantilla = ['bosch', 'dahua', 'dx', 'electronic1', 'garnet', 'hik', 'inim', 'nanocomm', 'siap'];
    if (!m || !conPlantilla.includes(m[1])) return;
    const frame = document.getElementById('receptora-frame');
    const main = document.querySelector('main');
    if (!frame || !main || main.querySelector('.uxp-aviso')) return;

    const r = m[1];
    const plantilla = '/ux/propuesta/informe-receptora.html?r=' + r + '&embed=1';
    const verOriginal = /[?&]informe=original\b/.test(location.search);
    if (!verOriginal) frame.setAttribute('src', plantilla);

    const aviso = document.createElement('div');
    aviso.className = 'uxp-aviso';
    aviso.innerHTML = verOriginal
      ? `<i class="ti ti-info-circle" aria-hidden="true"></i>
         <span>Estás viendo el informe original.</span>
         <a class="btn btn--secondary" href="${location.pathname}">Ver con la plantilla propuesta</a>`
      : `<i class="ti ti-layout-dashboard" aria-hidden="true"></i>
         <span>Propuesta: este informe usa la plantilla común de informes.</span>
         <a class="btn btn--secondary" href="${location.pathname}?informe=original">Ver informe original</a>`;
    const ref = main.querySelector('.comunicacion-receptoras-frame-wrap') || main.firstElementChild;
    ref.insertAdjacentElement('beforebegin', aviso);
  }

  // ── Arranque ──────────────────────────────────────────────────────
  function cuandoHayHeader(fn) {
    if (document.querySelector('.site-header')) fn();
    else document.addEventListener('sp:header-loaded', fn, { once: true });
  }
  function alCargar(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }

  // Dentro de un iframe (por ejemplo la plantilla de informe embebida en
  // la página de una receptora) no se arma nada: ya lo hace la página.
  if (window.top !== window.self) return;

  registrarVisita();
  cuandoHayHeader(armarMenu);
  alCargar(() => {
    agruparHome();
    recientesHome();
    plantillaEnReceptora();
    abrirFichaDesdeHash();
  });
})();
