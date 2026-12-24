/**
 * fichas-editor-form.js — Formulario por pestaña para el editor de fichas.
 *
 * El editor (js/fichas-editor.js) guarda cada pestaña de la ficha como
 * JSON en un textarea. Este archivo suma, arriba de cada textarea, un
 * formulario armado a partir de ese JSON: campos con etiqueta y ayuda,
 * listas con "Agregar", "Subir", "Bajar" y "Quitar". El textarea sigue
 * siendo la fuente de verdad: cada cambio del formulario se escribe ahí,
 * así que guardar, validar, crear versión y buscar funcionan igual.
 *
 * Cada pestaña tiene un selector "Formulario / JSON". La vista JSON queda
 * para cambios de estructura o para pegar contenido.
 */
(function fichasEditorForm() {
  'use strict';

  const TABS = ['general', 'equipamiento', 'precios', 'proceso', 'faq', 'competencia', 'areas'];

  // Etiquetas en castellano para las claves conocidas de la ficha
  const ETIQUETAS = {
    descripcion: 'Descripción', infocards: 'Tarjetas informativas', icon: 'Ícono', title: 'Título',
    body: 'Texto', comercializacion: 'Forma de comercialización', checklist: 'Check-list de lanzamiento',
    label: 'Etiqueta', status: 'Estado', kits: 'Kits', cols: 'Columnas', grupos: 'Grupos',
    servicios: 'Servicios', desc: 'Descripción', cards: 'Tarjetas de precio', value: 'Valor',
    sub: 'Subtítulo', featured: 'Destacada', alerta: 'Alerta', cancelacion: 'Cancelación',
    momento: 'Momento', penalidad: 'Penalidad', notas: 'Notas', color: 'Color', text: 'Texto',
    secciones: 'Secciones', pasos: 'Pasos', netsuite: 'Artículos de NetSuite', articulo: 'Artículo',
    codigo: 'Código', q: 'Pregunta', a: 'Respuesta', competidores: 'Competidores', filas: 'Filas',
    criterio: 'Criterio', sp: 'SP', valores: 'Valores', nota: 'Nota', area: 'Área',
    responsable: 'Responsable', comentarios: 'Comentarios', estado: 'Estado', fecha: 'Fecha',
    items: 'Ítems', nombre: 'Nombre', titulo: 'Título', detalle: 'Detalle', tipo: 'Tipo'
  };
  const AYUDAS = {
    icon: 'Nombre del ícono Tabler, por ejemplo ti-shield-check.',
    status: 'Estado del ítem, tal como lo muestra la ficha (por ejemplo ok, prog o rev).',
    color: 'Color de la nota, tal como lo usa la ficha (por ejemplo blue, red o amber).',
    featured: 'Marca esta tarjeta como la recomendada.',
    codigo: 'Código del artículo en NetSuite.'
  };
  // Claves de texto largo: se editan en un área de texto
  const LARGOS = new Set(['descripcion', 'body', 'a', 'desc', 'text', 'comentarios', 'nota', 'alerta', 'sub', 'detalle']);

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const etiqueta = k => ETIQUETAS[k] || String(k).replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());

  const estado = {}; // tab → { valor, modo: 'form' | 'json' }

  const textareaDe = tab => document.querySelector(`.fe-tab-textarea[data-tab="${tab}"]`);

  // ── Molde vacío para un ítem nuevo de una lista ───────────────────
  function vacioComo(v) {
    if (Array.isArray(v)) return [];
    if (v && typeof v === 'object') {
      const o = {};
      Object.keys(v).forEach(k => { o[k] = vacioComo(v[k]); });
      return o;
    }
    if (typeof v === 'number') return 0;
    if (typeof v === 'boolean') return false;
    return '';
  }

  // ── Escritura al textarea (fuente de verdad) ──────────────────────
  function volcar(tab) {
    const ta = textareaDe(tab);
    if (!ta) return;
    ta.value = JSON.stringify(estado[tab].valor, null, 2);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ── Render ────────────────────────────────────────────────────────
  // Cada campo conoce su "dueño" (objeto o array) y su clave, para
  // escribir el valor en el lugar correcto.
  let idSeq = 0;

  function campo(tab, duenio, clave, nombre) {
    const v = duenio[clave];
    const id = 'fef-' + (++idSeq);
    const ayuda = AYUDAS[nombre] ? `<span class="fef-ayuda" id="${id}-ayuda">${esc(AYUDAS[nombre])}</span>` : '';
    const describe = AYUDAS[nombre] ? ` aria-describedby="${id}-ayuda"` : '';

    if (Array.isArray(v)) return lista(tab, v, nombre);
    if (v && typeof v === 'object') return grupo(tab, v, nombre);

    const wrap = document.createElement('div');
    wrap.className = 'fef-campo';
    if (typeof v === 'boolean') {
      wrap.classList.add('fef-campo--check');
      wrap.innerHTML = `<label for="${id}"><input type="checkbox" id="${id}"${v ? ' checked' : ''}${describe}> ${esc(etiqueta(nombre))}</label>${ayuda}`;
      wrap.querySelector('input').addEventListener('change', ev => { duenio[clave] = ev.target.checked; volcar(tab); });
      return wrap;
    }
    if (typeof v === 'number') {
      wrap.innerHTML = `<label for="${id}">${esc(etiqueta(nombre))}</label><input type="number" id="${id}" class="admin-input" value="${esc(v)}"${describe}>${ayuda}`;
      wrap.querySelector('input').addEventListener('input', ev => { duenio[clave] = ev.target.value === '' ? 0 : Number(ev.target.value); volcar(tab); });
      return wrap;
    }
    const largo = LARGOS.has(nombre) || String(v || '').length > 90;
    wrap.innerHTML = `<label for="${id}">${esc(etiqueta(nombre))}</label>` +
      (largo
        ? `<textarea id="${id}" class="admin-input fef-textarea" rows="3"${describe}>${esc(v)}</textarea>`
        : `<input type="text" id="${id}" class="admin-input" value="${esc(v)}"${describe}>`) + ayuda;
    const input = wrap.querySelector('input, textarea');
    input.addEventListener('input', ev => { duenio[clave] = ev.target.value; volcar(tab); });
    if (/\[\s*A completar/i.test(String(v || ''))) wrap.classList.add('fef-campo--pendiente');
    return wrap;
  }

  function grupo(tab, obj, nombre) {
    const fs = document.createElement('fieldset');
    fs.className = 'fef-grupo';
    if (nombre != null) fs.innerHTML = `<legend>${esc(etiqueta(nombre))}</legend>`;
    Object.keys(obj).forEach(k => fs.appendChild(campo(tab, obj, k, k)));
    return fs;
  }

  function lista(tab, arr, nombre) {
    const fs = document.createElement('fieldset');
    fs.className = 'fef-lista';
    const titulo = nombre != null ? etiqueta(nombre) : 'Ítems';
    fs.innerHTML = `<legend>${esc(titulo)} <span class="fef-cant">${arr.length}</span></legend>`;
    const cuerpo = document.createElement('div');
    cuerpo.className = 'fef-lista__items';
    fs.appendChild(cuerpo);

    const repintar = () => {
      fs.querySelector('.fef-cant').textContent = arr.length;
      cuerpo.innerHTML = '';
      arr.forEach((_, i) => {
        const item = document.createElement('div');
        item.className = 'fef-item';
        const cab = document.createElement('div');
        cab.className = 'fef-item__head';
        cab.innerHTML = `<span class="fef-item__n">${i + 1}</span>
          <span class="fef-item__acciones">
            <button type="button" class="fef-btn" data-a="subir" aria-label="Subir ítem ${i + 1}"${i === 0 ? ' disabled' : ''}><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
            <button type="button" class="fef-btn" data-a="bajar" aria-label="Bajar ítem ${i + 1}"${i === arr.length - 1 ? ' disabled' : ''}><i class="ti ti-arrow-down" aria-hidden="true"></i></button>
            <button type="button" class="fef-btn fef-btn--quitar" data-a="quitar" aria-label="Quitar ítem ${i + 1}"><i class="ti ti-trash" aria-hidden="true"></i></button>
          </span>`;
        cab.addEventListener('click', async ev => {
          const b = ev.target.closest('[data-a]');
          if (!b) return;
          if (b.dataset.a === 'subir' && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
          if (b.dataset.a === 'bajar' && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
          if (b.dataset.a === 'quitar') {
            const ok = window.spConfirmar
              ? await window.spConfirmar(`¿Quitar el ítem ${i + 1} de "${titulo}"? El cambio se aplica al guardar.`, { titulo: 'Quitar ítem', aceptar: 'Quitar', peligro: true })
              : confirm(`¿Quitar el ítem ${i + 1}?`);
            if (!ok) return;
            arr.splice(i, 1);
          }
          volcar(tab);
          repintar();
        });
        item.appendChild(cab);
        const contenido = campo(tab, arr, i, null);
        // Un ítem simple (texto) no necesita etiqueta propia
        const lab = contenido.querySelector(':scope > label');
        if (lab && typeof arr[i] !== 'boolean') lab.classList.add('fef-oculta');
        item.appendChild(contenido);
        cuerpo.appendChild(item);
      });
    };

    const agregar = document.createElement('button');
    agregar.type = 'button';
    agregar.className = 'btn btn--secondary fef-agregar';
    agregar.innerHTML = `<i class="ti ti-plus" aria-hidden="true"></i> Agregar a ${esc(titulo.toLowerCase())}`;
    agregar.addEventListener('click', () => {
      arr.push(arr.length ? vacioComo(arr[arr.length - 1]) : '');
      volcar(tab);
      repintar();
      const ultimo = cuerpo.lastElementChild && cuerpo.lastElementChild.querySelector('input, textarea');
      if (ultimo) ultimo.focus();
    });
    fs.appendChild(agregar);
    repintar();
    return fs;
  }

  // ── Por pestaña: selector de modo y formulario ────────────────────
  function prepararTab(tab) {
    const ta = textareaDe(tab);
    if (!ta || ta.dataset.fefListo) return;
    ta.dataset.fefListo = '1';
    const tabEl = ta.closest('.fe-tab');
    const acciones = tabEl.querySelector('.fe-tab__actions');

    const selector = document.createElement('div');
    selector.className = 'fef-modo';
    selector.setAttribute('role', 'group');
    selector.setAttribute('aria-label', 'Modo de edición de ' + tab);
    selector.innerHTML = `
      <button type="button" class="fef-modo__btn" data-modo="form" aria-pressed="true">Formulario</button>
      <button type="button" class="fef-modo__btn" data-modo="json" aria-pressed="false">JSON</button>`;
    acciones.insertAdjacentElement('afterbegin', selector);
    selector.addEventListener('click', ev => {
      const b = ev.target.closest('[data-modo]');
      if (b) cambiarModo(tab, b.dataset.modo);
    });

    const form = document.createElement('div');
    form.className = 'fef-form';
    form.dataset.tab = tab;
    ta.insertAdjacentElement('beforebegin', form);

    estado[tab] = { valor: null, modo: 'form' };
    cambiarModo(tab, 'form');
  }

  function cambiarModo(tab, modo) {
    const ta = textareaDe(tab);
    const tabEl = ta.closest('.fe-tab');
    const form = tabEl.querySelector('.fef-form');
    const formatear = tabEl.querySelector('.fe-tab-format');
    if (modo === 'form') {
      let valor;
      try {
        valor = JSON.parse(ta.value || '{}');
      } catch (e) {
        if (ta.value.trim()) {
          (window.spAviso || window.alert)('El JSON de "' + tab + '" tiene un error. Corregilo en la vista JSON para usar el formulario.');
          modo = 'json';
        } else valor = {};
      }
      if (modo === 'form') {
        estado[tab].valor = valor;
        idSeq = 0;
        form.innerHTML = '';
        form.appendChild(Array.isArray(valor) ? lista(tab, valor, null) : grupo(tab, valor, null));
      }
    }
    estado[tab].modo = modo;
    form.hidden = modo !== 'form';
    ta.hidden = modo !== 'json';
    if (formatear) formatear.hidden = modo !== 'json';
    tabEl.querySelectorAll('.fef-modo__btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modo === modo)));
  }

  // Vuelve a armar los formularios cuando el editor carga otra versión
  function refrescarTodo() {
    TABS.forEach(tab => {
      if (!estado[tab]) return;
      cambiarModo(tab, estado[tab].modo === 'json' ? 'json' : 'form');
    });
  }

  // ── Enganche con js/fichas-editor.js ──────────────────────────────
  // Sus funciones son globales: se envuelven para refrescar el formulario
  // después de que carguen o limpien el contenido.
  function envolver(nombre, despues) {
    const original = window[nombre];
    if (typeof original !== 'function' || original.__fef) return;
    const envuelta = function () {
      const r = original.apply(this, arguments);
      despues.apply(this, arguments);
      return r;
    };
    envuelta.__fef = true;
    window[nombre] = envuelta;
  }

  function iniciar() {
    if (!document.querySelector('.fe-tab-textarea')) return false;
    TABS.forEach(prepararTab);
    envolver('loadVersionIntoForm', refrescarTodo);
    envolver('clearForm', refrescarTodo);
    envolver('formatTab', tab => { if (estado[tab] && estado[tab].modo === 'form') cambiarModo(tab, 'form'); });
    // El buscador del editor marca texto en el JSON: muestra esa vista
    envolver('selectSearchResult', r => {
      if (r && r.tab && estado[r.tab]) cambiarModo(r.tab, 'json');
    });
    return true;
  }

  // Los textareas los crea fichas-editor.js cuando la sesión está lista
  if (!iniciar()) {
    const obs = new MutationObserver(() => { if (iniciar()) obs.disconnect(); });
    document.addEventListener('DOMContentLoaded', () => {
      if (!iniciar()) obs.observe(document.body, { childList: true, subtree: true });
    });
  }
})();
