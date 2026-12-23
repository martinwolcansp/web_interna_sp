/**
 * header.js — Loader del componente site-header + breadcrumb automático
 *
 * Uso sin breadcrumb (home u otras páginas raíz):
 *
 *   <div id="site-header"></div>
 *   <script src="/components/header/header.js"></script>
 *
 * Con breadcrumb (JSON array; último ítem sin href = página actual):
 *
 *   <div id="site-header"
 *     data-breadcrumb='[{"label":"Inicio","href":"/index.html"},{"label":"Mapa de Servicios"}]'>
 *   </div>
 *   <script src="/components/header/header.js"></script>
 */

(function loadHeader() {
  const placeholder = document.getElementById('site-header');
  if (!placeholder) return;

  const breadcrumb = placeholder.dataset.breadcrumb || null;

  fetch('/components/header/header.html')
    .then(res => {
      if (!res.ok) throw new Error('No se pudo cargar el header');
      return res.text();
    })
    .then(html => {
      placeholder.insertAdjacentHTML('beforebegin', html);

      if (breadcrumb) {
        let items;
        try {
          items = JSON.parse(breadcrumb);
        } catch (e) {
          console.error('[header.js] data-breadcrumb inválido:', e);
          placeholder.remove();
          return;
        }

        const nav = document.createElement('nav');
        nav.className = 'breadcrumb';
        nav.setAttribute('aria-label', 'Navegación de retorno');

        items.forEach((item, index) => {
          const isFirst = index === 0;
          const isLast  = index === items.length - 1;

          if (!isFirst) {
            const sep = document.createElement('span');
            sep.className = 'breadcrumb__sep';
            sep.setAttribute('aria-hidden', 'true');
            sep.textContent = '/';
            nav.appendChild(sep);
          }

          if (isLast) {
            const span = document.createElement('span');
            span.className = 'breadcrumb__current';
            span.setAttribute('aria-current', 'page');
            span.textContent = item.label;
            nav.appendChild(span);
          } else {
            const a = document.createElement('a');
            a.className = 'breadcrumb__link';
            a.href = item.href;
            if (isFirst) {
              a.innerHTML = '<i class="ti ti-arrow-left" aria-hidden="true"></i> ' + item.label;
            } else {
              a.textContent = item.label;
            }
            nav.appendChild(a);
          }
        });

        placeholder.insertAdjacentElement('beforebegin', nav);
      }

      placeholder.remove();

      // Avisa al resto del sitio que el header ya está en el DOM, para que
      // auth.js pueda engancharse a #auth-area (ver js/auth.js).
      document.dispatchEvent(new CustomEvent('sp:header-loaded'));
    })
    .catch(err => console.error('[header.js]', err));
})();

/**
 * Franja de ambiente: en desarrollo muestra "AMBIENTE DE DESARROLLO" arriba
 * de la página, para no confundirlo con producción. El ambiente lo decide
 * js/config.js (window.SP_CONFIG). En producción, o en páginas que no
 * cargan config.js, no muestra nada.
 */
(function franjaAmbiente() {
  const cfg = window.SP_CONFIG;
  if (!cfg || cfg.nombre !== 'desarrollo') return;

  const franja = document.createElement('div');
  franja.className = 'sp-franja-ambiente';
  franja.setAttribute('role', 'note');
  franja.textContent = 'AMBIENTE DE DESARROLLO — los cambios no afectan a producción';
  franja.style.cssText = [
    'background:#b45309',
    'color:#ffffff',
    'text-align:center',
    'font:600 13px/1.4 Calibri, "Segoe UI", Arial, sans-serif',
    'letter-spacing:0.04em',
    'padding:6px 12px'
  ].join(';');

  document.body.insertAdjacentElement('afterbegin', franja);
})();

/**
 * Vista previa del rediseño UX/UI (Fase 1). SOLO en desarrollo.
 *
 * Carga /ux/propuesta/propuesta.css encima de los estilos de la página,
 * sin cambiar el HTML, para comparar el diseño actual con la propuesta
 * con datos reales. Se activa y desactiva con el botón de la franja de
 * ambiente, o desde la URL:
 *   ?ux=v2  → activa la propuesta (queda guardada en este navegador)
 *   ?ux=0   → vuelve al diseño actual
 * En producción no hace nada: depende de window.SP_CONFIG, igual que la
 * franja.
 */
(function vistaPreviaUX() {
  const cfg = window.SP_CONFIG;
  if (!cfg || cfg.nombre !== 'desarrollo') return;

  const CLAVE = 'sp-ux-preview';
  const HOJA = '/ux/propuesta/propuesta.css';

  function leer() {
    try { return window.localStorage.getItem(CLAVE); } catch (e) { return null; }
  }
  function guardar(valor) {
    try {
      if (valor) window.localStorage.setItem(CLAVE, valor);
      else window.localStorage.removeItem(CLAVE);
    } catch (e) { /* sin almacenamiento: la vista previa dura solo esta carga */ }
  }

  const params = new URLSearchParams(window.location.search);
  const pedido = params.get('ux');
  if (pedido === 'v2') guardar('v2');
  if (pedido === '0') guardar(null);

  const activa = pedido === 'v2' || (pedido !== '0' && leer() === 'v2');

  if (activa) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = HOJA;
    link.id = 'sp-ux-preview-css';
    document.head.appendChild(link);
    document.documentElement.setAttribute('data-ux', 'v2');

    // Vistas previas de navegación, home e informes (ux/propuesta/preview.js)
    const script = document.createElement('script');
    script.src = '/ux/propuesta/preview.js';
    script.defer = true;
    document.head.appendChild(script);
  }

  const franja = document.querySelector('.sp-franja-ambiente');
  if (!franja) return;

  const boton = document.createElement('button');
  boton.type = 'button';
  boton.textContent = activa ? 'Volver al diseño actual' : 'Ver propuesta UX v2';
  boton.style.cssText = [
    'margin-left:12px',
    'background:#ffffff',
    'color:#7c2d12',
    'border:0',
    'border-radius:4px',
    'padding:2px 10px',
    'font:600 12px/1.4 inherit',
    'cursor:pointer'
  ].join(';');
  boton.addEventListener('click', function () {
    guardar(activa ? null : 'v2');
    const url = new URL(window.location.href);
    url.searchParams.delete('ux');
    window.location.replace(url.toString());
  });
  franja.appendChild(boton);
})();
