#!/usr/bin/env node
/*
 * lint-ui.js — Línea de base y control del sistema de diseño (rediseño UX/UI).
 *
 * Uso:   node scripts/lint-ui.js            (resumen)
 *        node scripts/lint-ui.js --detalle  (además, lista por archivo)
 *        node scripts/lint-ui.js --json     (salida JSON, para comparar fases)
 *
 * Mide sobre todo el sitio (excluye .git, servicios/, node_modules/ y .claude/):
 *   - páginas HTML y cuántas no cargan css/tokens.css
 *   - colores hexadecimales distintos, y cuántos están fuera de tokens.css
 *   - familias tipográficas declaradas
 *   - tamaños de fuente en px distintos
 *   - atributos style="" en el HTML
 *   - bloques <style> embebidos en el HTML
 *   - @media, :focus-visible y prefers-reduced-motion en el CSS
 *   - valores de z-index distintos
 *   - alert( y confirm( en el JS
 */
'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const EXCLUIR = new Set(['.git', 'servicios', 'node_modules', '.claude']);
const args = process.argv.slice(2);
const DETALLE = args.includes('--detalle');
const JSON_OUT = args.includes('--json');

function recorrer(dir, salida) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUIR.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) recorrer(p, salida);
    else salida.push(p);
  }
  return salida;
}

const archivos = recorrer(RAIZ, []);
const rel = p => path.relative(RAIZ, p).split(path.sep).join('/');
const leer = p => fs.readFileSync(p, 'utf8');
const html = archivos.filter(p => p.endsWith('.html'));
const css = archivos.filter(p => p.endsWith('.css'));
const js = archivos.filter(p => p.endsWith('.js') && !rel(p).startsWith('scripts/'));

const RE_HEX = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const RE_FONT = /font-family\s*:\s*([^;"}]+)/g;
const RE_SIZE = /font-size\s*:\s*([0-9.]+px)/g;
const RE_Z = /z-index\s*:\s*(-?\d+)/g;

function normHex(h) {
  h = h.toLowerCase();
  if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  return h;
}

function todos(re, texto, grupo) {
  const out = [];
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(texto)) !== null) out.push(grupo ? m[grupo] : m[0]);
  return out;
}

const tokensPath = path.join(RAIZ, 'css', 'tokens.css');
const hexTokens = new Set(fs.existsSync(tokensPath) ? todos(RE_HEX, leer(tokensPath)).map(normHex) : []);

const hexTodos = new Set();
const hexFuera = new Set();
const fuentes = new Map();
const tamanos = new Set();
const zIndex = new Set();
const porArchivo = [];

let styleAttr = 0;
let styleBlocks = 0;
let media = 0;
let focusVisible = 0;
let reducedMotion = 0;
let alerts = 0;
let confirms = 0;
const sinTokens = [];

for (const p of [...html, ...css]) {
  const t = leer(p);
  const hex = todos(RE_HEX, t).map(normHex);
  const fueraArchivo = hex.filter(h => !hexTokens.has(h));
  hex.forEach(h => hexTodos.add(h));
  if (p !== tokensPath) fueraArchivo.forEach(h => hexFuera.add(h));
  todos(RE_FONT, t, 1).forEach(f => {
    const k = f.trim().replace(/\s*!important$/, '');
    fuentes.set(k, (fuentes.get(k) || 0) + 1);
  });
  todos(RE_SIZE, t, 1).forEach(s => tamanos.add(s));
  todos(RE_Z, t, 1).forEach(z => zIndex.add(Number(z)));
  media += todos(/@media\b/g, t).length;
  focusVisible += todos(/:focus-visible/g, t).length;
  reducedMotion += todos(/prefers-reduced-motion/g, t).length;

  const fila = { archivo: rel(p), hexFueraDeTokens: new Set(fueraArchivo).size };
  if (p.endsWith('.html')) {
    const attrs = todos(/\sstyle="/g, t).length;
    const blocks = todos(/<style[\s>]/g, t).length;
    styleAttr += attrs;
    styleBlocks += blocks;
    fila.styleAttr = attrs;
    fila.styleBlocks = blocks;
    fila.tokens = /tokens\.css/.test(t);
    if (!fila.tokens) sinTokens.push(rel(p));
  }
  porArchivo.push(fila);
}

for (const p of js) {
  const t = leer(p);
  alerts += todos(/\balert\(/g, t).length;
  confirms += todos(/\bconfirm\(/g, t).length;
}

const resumen = {
  fecha: new Date().toISOString().slice(0, 10),
  paginasHtml: html.length,
  paginasSinTokens: sinTokens.length,
  archivosCss: css.length,
  coloresHexDistintos: hexTodos.size,
  coloresHexEnTokens: hexTokens.size,
  coloresHexFueraDeTokens: hexFuera.size,
  familiasTipograficas: fuentes.size,
  tamanosFuentePxDistintos: tamanos.size,
  atributosStyle: styleAttr,
  bloquesStyleEnHtml: styleBlocks,
  mediaQueries: media,
  focusVisible: focusVisible,
  prefersReducedMotion: reducedMotion,
  zIndexDistintos: [...zIndex].sort((a, b) => a - b),
  alertEnJs: alerts,
  confirmEnJs: confirms
};

if (JSON_OUT) {
  console.log(JSON.stringify({ resumen, sinTokens, fuentes: Object.fromEntries(fuentes), porArchivo }, null, 2));
  process.exit(0);
}

const filas = [
  ['Páginas HTML', resumen.paginasHtml],
  ['Páginas sin tokens.css', resumen.paginasSinTokens],
  ['Archivos CSS', resumen.archivosCss],
  ['Colores hex distintos', resumen.coloresHexDistintos],
  ['  definidos en tokens.css', resumen.coloresHexEnTokens],
  ['  fuera de tokens.css', resumen.coloresHexFueraDeTokens],
  ['Declaraciones font-family distintas', resumen.familiasTipograficas],
  ['Tamaños de fuente px distintos', resumen.tamanosFuentePxDistintos],
  ['Atributos style="" en HTML', resumen.atributosStyle],
  ['Bloques <style> en HTML', resumen.bloquesStyleEnHtml],
  ['@media', resumen.mediaQueries],
  [':focus-visible', resumen.focusVisible],
  ['prefers-reduced-motion', resumen.prefersReducedMotion],
  ['z-index distintos', resumen.zIndexDistintos.join(', ')],
  ['alert( en JS', resumen.alertEnJs],
  ['confirm( en JS', resumen.confirmEnJs]
];
console.log(`lint-ui — ${resumen.fecha}`);
for (const [k, v] of filas) console.log(`${k.padEnd(38)} ${v}`);

if (DETALLE) {
  console.log('\nPáginas sin tokens.css:');
  sinTokens.forEach(s => console.log('  ' + s));
  console.log('\nArchivos con más colores fuera de tokens:');
  porArchivo
    .filter(f => f.hexFueraDeTokens > 0)
    .sort((a, b) => b.hexFueraDeTokens - a.hexFueraDeTokens)
    .slice(0, 20)
    .forEach(f => console.log(`  ${String(f.hexFueraDeTokens).padStart(4)}  ${f.archivo}`));
  console.log('\nArchivos HTML con más style="":');
  porArchivo
    .filter(f => f.styleAttr > 0)
    .sort((a, b) => b.styleAttr - a.styleAttr)
    .slice(0, 15)
    .forEach(f => console.log(`  ${String(f.styleAttr).padStart(4)}  ${f.archivo}`));
}
