/**
 * sp-ui.js — Comportamiento común de la interfaz (rediseño UX/UI).
 *
 * Se carga en todas las páginas con header, justo después de
 * components/header/header.js. Arma en el navegador, encima del HTML de
 * cada página:
 *
 *   1. Menú global por grupos, filtrado por los permisos del usuario.
 *   2. Buscador (Ctrl+K o "/"): secciones, páginas internas y fichas.
 *   3. Home agrupado por tema.
 *   4. Aviso en cada receptora con enlace a la plantilla de informe.
 */
(function uxPreview() {
  'use strict';

  if (window.__spUi) return;
  window.__spUi = true;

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
        console.warn('[sp-ui] no se pudieron leer los permisos', e);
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
    if (permisos !== null && window.supabaseClient) {
      try {
        const { data } = await window.supabaseClient.rpc('fn_mis_novedades');
        (data || []).slice(0, 50).forEach(n => {
          lista.push({ tipo: 'Novedad', label: n.titulo, donde: n.categoria || 'Pizarra', href: '/pages/novedad.html?id=' + encodeURIComponent(n.id), icon: 'ti-news' });
        });
      } catch (e) { /* sin novedades: el resto del índice sirve igual */ }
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
      // En un campo de búsqueda, Escape solo borraría el texto: cierra el buscador
      if (ev.key === 'Escape') { ev.preventDefault(); dialogo.close(); }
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
    else if (ev.key === 'Escape') {
      // Cierra el panel de historial de versiones (Mapa de Servicios, fichas)
      document.querySelectorAll('.version-selector__dropdown.is-open').forEach(d => {
        d.classList.remove('is-open');
        const b = d.parentElement && d.parentElement.querySelector('[aria-expanded]');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
    }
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

  // ── 5. Diálogo propio y avisos (reemplazan alert y confirm) ────────
  // window.spConfirmar(mensaje, { titulo, aceptar, cancelar, peligro }) → Promise<boolean>
  // window.spAviso(mensaje, tipo)  tipo: 'error' (por defecto) | 'ok' | 'info'
  function spConfirmar(mensaje, opciones) {
    const o = Object.assign({ titulo: 'Confirmar', aceptar: 'Aceptar', cancelar: 'Cancelar', peligro: false }, opciones || {});
    return new Promise(resolve => {
      const previo = document.activeElement;
      const dlg = document.createElement('dialog');
      dlg.className = 'sp-dialog';
      dlg.setAttribute('aria-labelledby', 'sp-dialog-titulo');
      dlg.innerHTML = `
        <h2 class="sp-dialog__title" id="sp-dialog-titulo">${esc(o.titulo)}</h2>
        <p class="sp-dialog__body">${esc(mensaje).replace(/\n/g, '<br>')}</p>
        <div class="sp-dialog__actions">
          <button type="button" class="btn btn--secondary" data-r="0">${esc(o.cancelar)}</button>
          <button type="button" class="btn ${o.peligro ? 'sp-btn--danger' : 'btn--primary'}" data-r="1">${esc(o.aceptar)}</button>
        </div>`;
      document.body.appendChild(dlg);
      const cerrar = r => {
        if (!dlg.open && !dlg.isConnected) return;
        dlg.close();
        dlg.remove();
        if (previo && previo.focus) previo.focus();
        resolve(r);
      };
      dlg.addEventListener('click', ev => {
        const b = ev.target.closest('[data-r]');
        if (b) cerrar(b.dataset.r === '1');
        else if (ev.target === dlg) cerrar(false);
      });
      dlg.addEventListener('cancel', ev => { ev.preventDefault(); cerrar(false); });
      dlg.showModal();
      // En acciones peligrosas el foco arranca en "Cancelar"
      dlg.querySelector(o.peligro ? '[data-r="0"]' : '[data-r="1"]').focus();
    });
  }

  let zonaAvisos = null;
  function spAviso(mensaje, tipo) {
    const t = ['ok', 'info', 'error'].includes(tipo) ? tipo : 'error';
    if (!zonaAvisos) {
      zonaAvisos = document.createElement('div');
      zonaAvisos.className = 'sp-toasts';
      zonaAvisos.setAttribute('role', 'status');
      zonaAvisos.setAttribute('aria-live', 'polite');
      document.body.appendChild(zonaAvisos);
    }
    const el = document.createElement('div');
    el.className = 'sp-toast sp-toast--' + t;
    const icon = { ok: 'ti-circle-check', info: 'ti-info-circle', error: 'ti-alert-circle' }[t];
    el.innerHTML = `<i class="ti ${icon}" aria-hidden="true"></i><span>${esc(mensaje)}</span>
      <button type="button" class="sp-toast__close" aria-label="Cerrar aviso"><i class="ti ti-x" aria-hidden="true"></i></button>`;
    el.querySelector('button').addEventListener('click', () => el.remove());
    zonaAvisos.appendChild(el);
    setTimeout(() => el.remove(), t === 'error' ? 9000 : 5000);
  }
  window.spConfirmar = spConfirmar;
  window.spAviso = spAviso;

  // Contenedor del contenido de la página: <main>, o el de las fichas de
  // Sector Comunicaciones, que no tienen <main>.
  function contenedorPrincipal() {
    return document.querySelector('main') || document.getElementById('app-ficha');
  }

  // ── 6. Accesibilidad: enlace "Saltar al contenido" ────────────────
  function saltarAlContenido() {
    const main = contenedorPrincipal();
    if (!main || document.querySelector('.sp-skip')) return;
    if (!main.id) main.id = 'contenido';
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    const a = document.createElement('a');
    a.className = 'sp-skip';
    a.href = '#' + main.id;
    a.textContent = 'Saltar al contenido';
    document.body.insertAdjacentElement('afterbegin', a);
  }

  // ── 7. Contenido que se carga después: pendientes, números, cargas ─
  // Se revisa el <main> cada vez que las páginas insertan contenido.
  const RE_PENDIENTE = /\[\s*A completar[^\]]*\]/i;
  const RE_NUMERO = /^[\s$+\-−]*\d[\d.,\s]*%?\s*$/;
  const RE_CARGANDO = /^\s*Cargando[^]{0,40}(…|\.\.\.)\s*$/;

  function marcarPendientes(raiz) {
    const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (RE_PENDIENTE.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest('.sp-pendiente, script, style, textarea, input')))
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
    });
    const nodos = [];
    while (walker.nextNode()) nodos.push(walker.currentNode);
    nodos.forEach(n => {
      const frag = document.createDocumentFragment();
      n.nodeValue.split(/(\[\s*A completar[^\]]*\])/i).forEach(parte => {
        if (!parte) return;
        if (RE_PENDIENTE.test(parte)) {
          const span = document.createElement('span');
          span.className = 'sp-pendiente';
          span.textContent = parte;
          span.title = 'Dato pendiente de completar';
          frag.appendChild(span);
        } else frag.appendChild(document.createTextNode(parte));
      });
      n.parentNode.replaceChild(frag, n);
    });
  }

  function marcarNumeros(raiz) {
    raiz.querySelectorAll('table td:not(.sp-num-ok)').forEach(td => {
      td.classList.add('sp-num-ok');
      if (td.children.length === 0 && RE_NUMERO.test(td.textContent)) td.classList.add('sp-num');
    });
  }

  function marcarCargas(raiz) {
    raiz.querySelectorAll('p, div, span, td, li').forEach(el => {
      if (el.children.length === 0 && RE_CARGANDO.test(el.textContent)) el.classList.add('sp-cargando');
      else if (el.classList.contains('sp-cargando') && !RE_CARGANDO.test(el.textContent)) el.classList.remove('sp-cargando');
    });
  }

  function vigilarContenido() {
    const main = contenedorPrincipal();
    if (!main) return;
    let pendiente = null;
    const revisar = () => {
      pendiente = null;
      obs.disconnect();
      try {
        marcarPendientes(main);
        marcarNumeros(main);
        marcarCargas(main);
        mejorarTablas(main);
      } finally {
        obs.observe(main, { childList: true, subtree: true, characterData: true });
      }
    };
    const obs = new MutationObserver(() => { if (!pendiente) pendiente = setTimeout(revisar, 150); });
    revisar();
  }

  // ── 8. Encabezado común: fecha de actualización y acciones ────────
  // Debajo del título de cada página: "Actualizado el …", "Copiar enlace"
  // e "Imprimir". La fecha sale de <meta name="sp-actualizado"
  // content="AAAA-MM-DD"> en el <head> de la página; si no está, no se
  // muestra (la fecha del archivo en el servidor es la del despliegue, no
  // la del contenido).
  function encabezadoComun() {
    const main = contenedorPrincipal();
    if (!main || main.classList.contains('home-wrap') || main.querySelector('.sp-page-meta')) return;
    if (document.getElementById('app-ficha')) return; // las fichas ya muestran versión y fecha
    const intro = main.querySelector('.proc-intro, .ind-intro, .cr-intro, .admin-page-header, .org-section__header, .informes-mkt-intro');
    const h1 = intro ? null : main.querySelector('h1');
    const destino = intro || (h1 && h1.parentElement);
    if (!destino) return;

    const meta = document.createElement('div');
    meta.className = 'sp-page-meta';
    const metaFecha = document.querySelector('meta[name="sp-actualizado"]');
    const m = metaFecha && /^(\d{4})-(\d{2})-(\d{2})$/.exec(metaFecha.content || '');
    const mod = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    const fechaValida = !!mod && !isNaN(mod);
    meta.innerHTML = `
      ${fechaValida ? `<span class="sp-page-meta__fecha"><i class="ti ti-clock" aria-hidden="true"></i> Actualizado el ${mod.toLocaleDateString('es-AR')}</span>` : ''}
      <span class="sp-page-meta__acciones">
        <button type="button" class="sp-link-btn" data-accion="copiar"><i class="ti ti-link" aria-hidden="true"></i> Copiar enlace</button>
        <button type="button" class="sp-link-btn" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button>
      </span>`;
    meta.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-accion]');
      if (!b) return;
      if (b.dataset.accion === 'imprimir') { window.print(); return; }
      try {
        await navigator.clipboard.writeText(location.href);
        spAviso('Enlace copiado.', 'ok');
      } catch (e) {
        spAviso('No se pudo copiar el enlace. Copialo desde la barra de direcciones.', 'error');
      }
    });
    if (h1 && !intro) h1.insertAdjacentElement('afterend', meta);
    else destino.appendChild(meta);
  }

  // ── 9. Tablas: buscar, ordenar y exportar ─────────────────────────
  // Se suma a las tablas de solo lectura con 8 filas o más. No toca
  // tablas con campos editables ni con celdas combinadas, ni las que ya
  // tienen herramientas propias (plantilla de informes).
  const MIN_FILAS = 8;
  const numeroDe = t => {
    const limpio = String(t).replace(/[^\d,.\-−]/g, '').replace('−', '-');
    if (!/\d/.test(limpio)) return null;
    const n = Number(limpio.replace(/\./g, '').replace(',', '.'));
    return isNaN(n) ? null : n;
  };

  function mejorarTablas(raiz) {
    raiz.querySelectorAll('table').forEach(tabla => {
      if (tabla.dataset.spTabla || tabla.closest('.uxr, .sp-sin-herramientas')) return;
      const thead = tabla.tHead, tbody = tabla.tBodies[0];
      if (!thead || !tbody) return;
      const filas = [...tbody.rows];
      if (filas.length < MIN_FILAS) return;
      if (tbody.querySelector('input, select, textarea, button, [rowspan], [colspan]')) return;
      const cab = thead.rows[thead.rows.length - 1];
      if (!cab || cab.querySelector('[colspan]')) return;
      tabla.dataset.spTabla = '1';

      const barra = document.createElement('div');
      barra.className = 'sp-table-tools';
      barra.innerHTML = `
        <label class="sp-table-tools__buscar">
          <i class="ti ti-search" aria-hidden="true"></i>
          <input type="search" placeholder="Buscar en la tabla" aria-label="Buscar en la tabla">
        </label>
        <span class="sp-table-tools__count" aria-live="polite"></span>
        <button type="button" class="sp-link-btn"><i class="ti ti-download" aria-hidden="true"></i> Exportar CSV</button>`;
      const ancla = tabla.parentElement && /scroll|wrap/i.test(tabla.parentElement.className) ? tabla.parentElement : tabla;
      ancla.insertAdjacentElement('beforebegin', barra);
      const input = barra.querySelector('input');
      const contador = barra.querySelector('.sp-table-tools__count');

      const filtrar = () => {
        const q = norm(input.value.trim());
        let visibles = 0;
        const actuales = [...tbody.rows];
        actuales.forEach(tr => {
          const ok = !q || norm(tr.textContent).includes(q);
          tr.hidden = !ok;
          if (ok) visibles++;
        });
        contador.textContent = q ? `${visibles} de ${actuales.length} filas` : `${actuales.length} filas`;
        let vacio = tbody.querySelector('.sp-tabla-vacia');
        if (q && !visibles) {
          if (!vacio) {
            vacio = tbody.insertRow();
            vacio.className = 'sp-tabla-vacia';
            const td = vacio.insertCell();
            td.colSpan = cab.cells.length;
            td.textContent = 'Ninguna fila coincide con la búsqueda.';
          }
          vacio.hidden = false;
        } else if (vacio) vacio.remove();
      };
      input.addEventListener('input', filtrar);

      [...cab.cells].forEach((th, col) => {
        if (!th.textContent.trim()) return;
        th.classList.add('sp-th-orden');
        th.tabIndex = 0;
        th.setAttribute('aria-sort', 'none');
        const ordenar = () => {
          const asc = th.getAttribute('aria-sort') !== 'ascending';
          [...cab.cells].forEach(c => c.hasAttribute('aria-sort') && c.setAttribute('aria-sort', 'none'));
          th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
          const rows = [...tbody.rows].filter(r => !r.classList.contains('sp-tabla-vacia'));
          const val = r => (r.cells[col] ? r.cells[col].textContent.trim() : '');
          const numericas = rows.every(r => !val(r) || numeroDe(val(r)) !== null);
          rows.sort((a, b) => {
            const va = val(a), vb = val(b);
            const d = numericas ? (numeroDe(va) || 0) - (numeroDe(vb) || 0) : va.localeCompare(vb, 'es', { numeric: true });
            return asc ? d : -d;
          });
          rows.forEach(r => tbody.appendChild(r));
        };
        th.addEventListener('click', ordenar);
        th.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ordenar(); } });
      });

      barra.querySelector('button').addEventListener('click', () => {
        const q = v => '"' + String(v).replace(/\s+/g, ' ').trim().replace(/"/g, '""') + '"';
        const lineas = [[...cab.cells].map(c => q(c.textContent))]
          .concat([...tbody.rows].filter(r => !r.hidden && !r.classList.contains('sp-tabla-vacia'))
            .map(r => [...r.cells].map(c => q(c.textContent))));
        const csv = lineas.map(l => l.join(';')).join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
        const titulo = (document.title || 'tabla').split(' — ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
        a.download = titulo + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
      });

      // Si la página vuelve a dibujar las filas, se reaplica la búsqueda
      new MutationObserver(() => { if (input.value) filtrar(); else contador.textContent = tbody.rows.length + ' filas'; })
        .observe(tbody, { childList: true });
      filtrar();
    });
  }

  // Quien puede editar la sección ve los "[A completar]" resaltados;
  // el resto ve una etiqueta neutra "Por definir".
  function marcarEditor() {
    const seccion = window.SP_SECCION_ID;
    if (!seccion || !window.supabaseClient) return;
    cargarPermisos().then(async p => {
      if (p === 'todas') { document.documentElement.classList.add('sp-puede-editar'); return; }
      if (p === null) return;
      try {
        const { data } = await window.supabaseClient.rpc('fn_mis_secciones_editables');
        if ((data || []).some(s => s.id === seccion)) document.documentElement.classList.add('sp-puede-editar');
      } catch (e) { /* sin permiso de edición: queda la vista de lectura */ }
    });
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
  // la página de una receptora) no se arma la navegación: ya lo hace la
  // página contenedora. Sí quedan disponibles el diálogo y los avisos.
  if (window.top !== window.self) { alCargar(vigilarContenido); return; }

  registrarVisita();
  cuandoHayHeader(armarMenu);
  alCargar(() => {
    saltarAlContenido();
    encabezadoComun();
    agruparHome();
    abrirFichaDesdeHash();
    vigilarContenido();
    marcarEditor();
  });
})();
