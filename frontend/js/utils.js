// Utilidades gerais compartilhadas por todas as páginas.

export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function berries(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('pt-BR').format(n) + ' ฿';
}

export function compactBerries(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' bi ฿';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' mi ฿';
  return new Intl.NumberFormat('pt-BR').format(n) + ' ฿';
}

export function factionClass(tipo) {
  return { Pirata: 'b-pirata', Marinheiro: 'b-marinheiro', Revolucionario: 'b-revolucionario' }[tipo] || 'b-civil';
}

export function fruitClass(tipo) {
  return { Logia: 'b-logia', Zoan: 'b-zoan', Paramecia: 'b-paramecia' }[tipo] || 'b-muted';
}

export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

export function storage(key, fallback = null) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; }
}
export function setStorage(key, val) {
  try { localStorage.setItem(key, val); } catch { /* armazenamento indisponível */ }
}

/** Foto real só quando existe; o fallback antigo (luffy.png para todos) vira silhueta. */
export function hasRealPhoto(c) {
  const url = c?.foto_url || '';
  if (!url) return false;
  if (url.endsWith('assets/luffy.png')) return /luffy/i.test(c.nome || '');
  return true;
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Personagens criados pelo grupo (não existem no mangá, então não há retrato oficial). */
export const ORIGINALS = new Set(['Milo Rask', 'Dorric Vex', 'Hana Sakai', 'Gorou Tanaka']);
