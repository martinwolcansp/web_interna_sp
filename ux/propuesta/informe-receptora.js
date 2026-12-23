/**
 * informe-receptora.js — Plantilla común de informes (vista previa F1).
 *
 * Un solo código para los 9 informes de receptoras que comparten formato
 * de datos (const D = {...} dentro de pages/comunicacion-receptoras/<r>/informe.html).
 * Lee ese archivo, extrae D y las notas metodológicas, y arma siempre la
 * misma estructura: encabezado, indicadores, puntos a revisar, gráficos,
 * tablas y notas. Si esta plantilla se aprueba, los informes nuevos solo
 * tendrían que generar los datos, no una página entera.
 */
(function informeReceptora() {
  'use strict';

  const RECEPTORAS = [
    ['bosch', 'Bosch D6600'], ['dahua', 'Dahua IP IoT'], ['dx', 'DX'], ['electronic1', 'Electronic Line 1'],
    ['garnet', 'Garnet'], ['hik', 'HIK-IP Receiver Pro'], ['inim', 'INIM'], ['nanocomm', 'Nanocomm'], ['siap', 'SIAip']
  ];
  const CATS = [
    ['apertura_cierre', 'Apertura / cierre'], ['test', 'Test periódico'], ['anulacion', 'Anulación de zona'],
    ['alarma', 'Alarma'], ['restauracion', 'Restauración'], ['falla_energia', 'Falla de energía'],
    ['falla_comunicacion', 'Falla de comunicación'], ['otros', 'Otros']
  ];
  const ESTADOS = {
    good: ['Comunicando', 'uxr-pill--ok'],
    warning: ['Atención', 'uxr-pill--warn'],
    critical: ['Sin señal reciente', 'uxr-pill--crit']
  };
  const PASO = 100;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = n => Number(n || 0).toLocaleString('es-AR');
  const pct = (a, b) => b ? (a / b * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' %' : '—';
  const dec = n => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 1 });
  const estadoDe = gap => gap <= 1 ? 'good' : (gap <= 3 ? 'warning' : 'critical');
  const fecha = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + ' ' + iso.slice(11, 16) : '—';

  // ── Lectura de los datos del informe actual ────────────────────────
  // Recorre el objeto JSON que empieza en "const D = " respetando strings,
  // para no depender de qué código viene después en cada archivo.
  function extraerD(texto) {
    const marca = 'const D = ';
    const ini = texto.indexOf(marca);
    if (ini < 0) throw new Error('El informe no tiene el formato de datos esperado.');
    let i = ini + marca.length, prof = 0, enStr = false, escape = false;
    const desde = i;
    for (; i < texto.length; i++) {
      const ch = texto[i];
      if (enStr) {
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === '"') enStr = false;
        continue;
      }
      if (ch === '"') enStr = true;
      else if (ch === '{') prof++;
      else if (ch === '}') { prof--; if (prof === 0) break; }
    }
    return JSON.parse(texto.slice(desde, i + 1));
  }

  async function cargar(r) {
    const res = await fetch('/pages/comunicacion-receptoras/' + r + '/informe.html', { cache: 'no-store' });
    if (!res.ok) throw new Error('No se pudo leer el informe (' + res.status + ').');
    const texto = await res.text();
    const D = extraerD(texto);
    const doc = new DOMParser().parseFromString(texto, 'text/html');
    const notas = [...doc.querySelectorAll('#notes li')].map(li => li.textContent.trim()).filter(Boolean);
    const gen = (texto.match(/Análisis generado el ([0-9/]+)/) || [])[1] || '';
    return { D, notas, gen };
  }

  // ── Render ─────────────────────────────────────────────────────────
  function encabezado(D, r, gen) {
    document.title = 'Comunicación ' + D.nombre + ' — Plantilla propuesta — SP Seguridad';
    $('r-title').textContent = 'Comunicación ' + D.nombre;
    $('r-meta').innerHTML = [
      '<span><i class="ti ti-calendar" aria-hidden="true"></i> ' + esc(D.periodo) + '</span>',
      '<span><i class="ti ti-antenna" aria-hidden="true"></i> ' + esc(D.via) + '</span>',
      '<span><i class="ti ti-database" aria-hidden="true"></i> Eventos exportados de ByKom' + (gen ? ' · generado el ' + esc(gen) : '') + '</span>'
    ].join('');
    $('r-original').href = '/pages/comunicacion-receptoras/' + r + '.html';
  }

  function kpis(D) {
    // D.ago es la cantidad del informe de agosto, el último informe anterior.
    const mes = 'agosto';
    const delta = D.ago != null ? D.clientes - D.ago : null;
    const deltaTxt = delta == null ? 'Receptora nueva' : (delta >= 0 ? '+' : '−') + fmt(Math.abs(delta)) + ' vs ' + mes + ' (' + fmt(D.ago) + ')';
    const items = [
      { v: fmt(D.clientes), l: 'Clientes comunicados', m: deltaTxt, tono: delta != null && delta < 0 ? 'baja' : '' },
      { v: fmt(D.sinsenal), l: 'Sin señal reciente', m: pct(D.sinsenal, D.clientes) + ' de los clientes · más de 3 días', tono: 'crit' },
      { v: fmt(D.atencion), l: 'En atención', m: 'Sin señal entre 1 y 3 días', tono: 'warn' },
      { v: fmt(D.otra), l: 'Comunican también por otra receptora', m: pct(D.otra, D.clientes) + ' de los clientes' }
    ];
    $('r-kpis').innerHTML = items.map(k => `
      <div class="uxr-kpi${k.tono ? ' uxr-kpi--' + k.tono : ''}">
        <span class="uxr-kpi__label">${esc(k.l)}</span>
        <span class="uxr-kpi__value">${esc(k.v)}</span>
        <span class="uxr-kpi__meta">${esc(k.m)}</span>
      </div>`).join('');
    const grupos = Object.entries(D.grupos || {}).sort((a, b) => b[1] - a[1]).map(([g, n]) => g + ' ' + fmt(n)).join(' · ');
    $('r-kpis-sec').innerHTML =
      '<span><b>' + fmt(D.senales) + '</b> señales registradas</span>' +
      '<span><b>' + fmt(D.noise_total) + '</b> señales sin identificar (excluidas)</span>' +
      (grupos ? '<span>Clientes por grupo: <b>' + esc(grupos) + '</b></span>' : '');
  }

  function alertas(D) {
    const lista = (D.alerts || []);
    $('r-alerts-block').hidden = !lista.length;
    $('r-alerts').innerHTML = lista.map(a => `
      <article class="uxr-alert uxr-alert--${a.t === 'warn' ? 'warn' : 'info'}">
        <i class="ti ${a.t === 'warn' ? 'ti-alert-triangle' : 'ti-info-circle'}" aria-hidden="true"></i>
        <div><h3>${esc(a.h)}</h3><p>${esc(a.p)}</p></div>
      </article>`).join('');
  }

  function barrasCategorias(D) {
    const datos = CATS.map(([k, l]) => ({ l, v: (D.cat_counts || {})[k] || 0 })).sort((a, b) => b.v - a.v);
    const max = Math.max(1, ...datos.map(d => d.v));
    $('r-cat-sub').textContent = fmt(D.senales) + ' señales de clientes identificados';
    $('r-cat').innerHTML = datos.map(d => `
      <div class="uxr-bar">
        <span class="uxr-bar__label">${esc(d.l)}</span>
        <span class="uxr-bar__track"><span class="uxr-bar__fill" style="width:${(d.v / max * 100).toFixed(1)}%"></span></span>
        <span class="uxr-bar__value">${fmt(d.v)} <small>${pct(d.v, D.senales)}</small></span>
      </div>`).join('');
  }

  function tendencia(D) {
    const serie = D.daily_all || [];
    const n = serie.length;
    if (n < 2) { $('r-trend').innerHTML = '<p class="uxr-block__sub">Sin datos diarios.</p>'; return; }
    const W = 560, H = 220, pl = 48, pr = 24, pt = 12, pb = 26, w = W - pl - pr, h = H - pt - pb;
    const minV = Math.min(...serie), maxV = Math.max(...serie);
    const rango = Math.max(1, maxV - minV);
    const lo = Math.max(0, Math.floor((minV - rango * 0.4) / 10) * 10);
    const hi = Math.ceil((maxV + rango * 0.2) / 10) * 10;
    const x = i => pl + i / (n - 1) * w;
    const y = v => pt + h - (v - lo) / (hi - lo) * h;
    const linea = serie.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
    const area = linea + ` L${x(n - 1).toFixed(1)} ${pt + h} L${x(0).toFixed(1)} ${pt + h} Z`;
    const ticksY = [0, 0.5, 1].map(f => Math.round(lo + (hi - lo) * f));
    const mes = (String(D.periodo).match(/\d{2}\/(\d{2})\//) || [])[1] || '';
    const ticksX = [0, Math.round((n - 1) / 3), Math.round(2 * (n - 1) / 3), n - 1];
    const prom = Math.round(serie.reduce((a, b) => a + b, 0) / n);
    $('r-trend-sub').textContent = 'Promedio ' + fmt(prom) + ' por día · mínimo ' + fmt(minV) + ' · máximo ' + fmt(maxV);
    $('r-trend').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Clientes comunicados por día, promedio ${fmt(prom)}">
        ${ticksY.map(t => `<line x1="${pl}" x2="${W - pr}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="uxr-grid"/>
          <text x="${pl - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" class="uxr-axis">${fmt(t)}</text>`).join('')}
        ${ticksX.map(i => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="uxr-axis">${i + 1}/${Number(mes)}</text>`).join('')}
        <path d="${area}" class="uxr-area"/>
        <path d="${linea}" class="uxr-line"/>
        ${serie.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="7" class="uxr-hit"><title>${i + 1}/${Number(mes)}: ${fmt(v)} clientes</title></circle>`).join('')}
      </svg>`;
  }

  function subReceptoras(D) {
    const subs = D.subs || [];
    $('r-subs-block').hidden = subs.length < 2;
    $('r-subs').innerHTML = `
      <thead><tr><th>Sub-receptora</th><th class="num">Clientes</th><th class="num">Señales</th><th class="num">Sin identificar</th></tr></thead>
      <tbody>${subs.slice().sort((a, b) => b.clientes - a.clientes).map(s => `
        <tr><td>${esc(s.sub)}</td><td class="num">${fmt(s.clientes)}</td><td class="num">${fmt(s.senales)}</td>
        <td class="num">${fmt(s.noise)} <small>${pct(s.noise, s.senales + s.noise)}</small></td></tr>`).join('')}
      </tbody>`;
  }

  // ── Tabla de clientes: filtros, orden, paginado y exportación ──────
  const estadoTabla = { k: 'gap', dir: -1, limite: PASO };

  function filtrar(D) {
    const q = $('f-q').value.trim().toLowerCase();
    const fe = $('f-estado').value, fs = $('f-sub').value, fo = $('f-otra').value;
    const lista = D.clients.filter(c =>
      (!q || c.c.toLowerCase().includes(q) || String(c.n).toLowerCase().includes(q)) &&
      (!fe || c._estado === fe) &&
      (!fs || String(c.sub).split(', ').includes(fs)) &&
      (!fo || (fo === 'si' ? !!c.og : !c.og)));
    const { k, dir } = estadoTabla;
    return lista.sort((a, b) => {
      const va = a[k], vb = b[k];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), 'es') * dir;
    });
  }

  function tablaClientes(D) {
    const filas = filtrar(D);
    const vista = filas.slice(0, estadoTabla.limite);
    $('r-cli-count').textContent = fmt(filas.length) + ' de ' + fmt(D.clients.length) + ' clientes' + (filas.length > vista.length ? ' · mostrando ' + fmt(vista.length) : '');
    $('r-cli').querySelector('tbody').innerHTML = vista.length ? vista.map(c => {
      const [txt, cls] = ESTADOS[c._estado];
      return `<tr>
        <td class="mono">${esc(c.c)}</td>
        <td>${esc(c.n)}${c.og ? `<span class="uxr-otra" title="Última señal por ${esc(c.og)} hace ${dec(c.ogap)} días">También ${esc(c.og)}</span>` : ''}</td>
        <td>${esc(c.sub)}</td>
        <td class="num">${fmt(c.s)}</td>
        <td class="num">${fmt(c.d)}</td>
        <td class="mono">${fecha(c.l)}</td>
        <td class="num">${dec(c.gap)}</td>
        <td><span class="uxr-pill ${cls}">${txt}</span></td>
      </tr>`;
    }).join('') : '<tr><td colspan="8" class="uxr-empty">Ningún cliente coincide con los filtros.</td></tr>';
    $('r-more').hidden = filas.length <= vista.length;
    $('r-cli').querySelectorAll('th[data-k]').forEach(th => {
      th.setAttribute('aria-sort', th.dataset.k === estadoTabla.k ? (estadoTabla.dir > 0 ? 'ascending' : 'descending') : 'none');
    });
  }

  function exportarCSV(D, r) {
    const filas = filtrar(D);
    const cab = ['Código', 'Cliente', 'Sub-receptora', 'Señales', 'Días con señal', 'Primera señal', 'Última señal', 'Días sin señal', 'Estado', 'Otra receptora'];
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = [cab.map(q).join(';')].concat(filas.map(c => [
      c.c, c.n, c.sub, c.s, c.d, c.f, c.l, String(c.gap).replace('.', ','), ESTADOS[c._estado][0], c.og || ''
    ].map(q).join(';'))).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'clientes-' + r + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function ruido(D) {
    const lista = (D.noise || []).slice().sort((a, b) => b.n - a.n);
    $('r-noise-block').hidden = !lista.length;
    $('r-noise-sub').textContent = fmt(D.noise_total) + ' señales en ' + lista.length + ' grupos';
    $('r-noise').innerHTML = `
      <thead><tr><th>Sub-receptora</th><th>Detalle</th><th class="num">Señales</th><th>Primera</th><th>Última</th></tr></thead>
      <tbody>${lista.map(z => `<tr><td>${esc(z.sub)}</td><td>${esc(z.det)}</td><td class="num">${fmt(z.n)}</td><td class="mono">${esc(z.f)}</td><td class="mono">${esc(z.l)}</td></tr>`).join('')}</tbody>`;
  }

  function notas(lista, D) {
    $('r-notes').innerHTML = lista.concat(D.extra || []).map(t => '<li>' + esc(t) + '</li>').join('');
  }

  // ── Arranque ───────────────────────────────────────────────────────
  async function iniciar() {
    const pedida = new URLSearchParams(location.search).get('r') || 'garnet';
    const r = RECEPTORAS.some(([id]) => id === pedida) ? pedida : 'garnet';

    const sel = $('r-select');
    sel.innerHTML = RECEPTORAS.map(([id, nombre]) => `<option value="${id}"${id === r ? ' selected' : ''}>${esc(nombre)}</option>`).join('');
    sel.addEventListener('change', () => { location.search = '?r=' + sel.value; });
    $('r-print').addEventListener('click', () => window.print());

    let datos;
    try {
      datos = await cargar(r);
    } catch (e) {
      $('r-title').textContent = 'No se pudo cargar el informe';
      $('r-error').hidden = false;
      $('r-error').textContent = e.message;
      return;
    }
    const { D } = datos;
    D.clients.forEach(c => { c._estado = estadoDe(c.gap); });

    encabezado(D, r, datos.gen);
    kpis(D);
    alertas(D);
    barrasCategorias(D);
    tendencia(D);
    subReceptoras(D);
    ruido(D);
    notas(datos.notas, D);

    const fsub = $('f-sub');
    (D.subs || []).forEach(s => fsub.insertAdjacentHTML('beforeend', `<option>${esc(s.sub)}</option>`));
    ['f-q', 'f-estado', 'f-sub', 'f-otra'].forEach(id => $(id).addEventListener('input', () => { estadoTabla.limite = PASO; tablaClientes(D); }));
    $('r-cli').querySelectorAll('th[data-k] button').forEach(b => b.addEventListener('click', () => {
      const k = b.parentElement.dataset.k;
      estadoTabla.dir = estadoTabla.k === k ? -estadoTabla.dir : (['s', 'd', 'gap', 'l'].includes(k) ? -1 : 1);
      estadoTabla.k = k;
      tablaClientes(D);
    }));
    $('r-more').addEventListener('click', () => { estadoTabla.limite += PASO; tablaClientes(D); });
    $('r-csv').addEventListener('click', () => exportarCSV(D, r));
    tablaClientes(D);
  }

  iniciar();
})();
