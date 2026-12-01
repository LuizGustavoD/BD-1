// Busca global "Ctrl+K" (Fuse.js): personagens, frutas, organizações, navios, ilhas,
// poneglyphs, arcos, sistemas de combate, missões e páginas, tolerante a erros de digitação.
import { api } from './api.js';
import { esc, compactBerries, hasRealPhoto, $ } from './utils.js';
import { art } from './ui.js';

let index = null;
let fuse = null;
let results = [];
let active = 0;

const TYPE = {
  page: { icon: 'fa-compass', label: 'Ilha' },
  mission: { icon: 'fa-flag', label: 'Missão' },
  personagens: { icon: 'fa-user-ninja', label: 'Personagem' },
  akuma_no_mi: { icon: 'fa-apple-whole', label: 'Akuma no Mi' },
  organizacoes: { icon: 'fa-flag', label: 'Organização' },
  navios: { icon: 'fa-ship', label: 'Navio' },
  locais: { icon: 'fa-map-location-dot', label: 'Ilha / Local' },
  poneglyphs: { icon: 'fa-monument', label: 'Poneglyph' },
  arcos_eventos: { icon: 'fa-book-open', label: 'Arco' },
  sistemas_combate: { icon: 'fa-hand-fist', label: 'Combate' },
};

async function buildIndex(islands) {
  const [chars, fruits, world, missions] = await Promise.all([
    api.characters(), api.fruits(), api.world(), api.missions(),
  ]);
  const items = [];
  islands.forEach((i) => items.push({ type: 'page', label: i.name, sub: i.concept, tags: i.route, go: `#/${i.route}` }));
  missions.missions.forEach((m) => items.push({ type: 'mission', label: `Busca ${m.numero}: ${m.titulo}`, sub: m.subtitulo, tags: 'busca sql mql', go: `#/missoes/${m.id}` }));
  chars.items.forEach((c) => items.push({
    type: 'personagens', label: c.nome, sub: `${c.alcunha || ''} · ${c.afiliacao_principal || ''}`,
    tags: [(c.akuma_no_mi || []).map((f) => f.nome).join(' '), (c.titulos || []).map((t) => t.nome).join(' '), c.tipo_pessoa].join(' '),
    person: c.id_pessoa, extra: c.recompensa ? compactBerries(c.recompensa) : '', photo: hasRealPhoto(c) ? c.foto_url : null,
  }));
  fruits.items.forEach((f) => items.push({ type: 'akuma_no_mi', label: f.nome, sub: `${f.tipo} · ${(f.usuarios || []).map((u) => u.nome).join(', ')}`, tags: f.poder, doc: f }));
  [['organizacoes', 'nome', 'tipo'], ['navios', 'nome', 'tipo'], ['locais', 'nome', 'mar'], ['poneglyphs', 'nome', 'subtipo'], ['arcos_eventos', 'nome', 'narrativa_principal'], ['sistemas_combate', 'nome_sistema', 'categoria_combate']]
    .forEach(([col, nameKey, subKey]) => (world[col] || []).forEach((d) => items.push({ type: col, label: d[nameKey], sub: d[subKey] || '', tags: '', doc: d })));
  index = items;
  fuse = window.Fuse
    ? new window.Fuse(items, { keys: [{ name: 'label', weight: 3 }, { name: 'sub', weight: 1 }, { name: 'tags', weight: 0.6 }], threshold: 0.38, ignoreLocation: true })
    : null;
}

function search(q) {
  if (!q.trim()) {
    return index.filter((i) => i.type === 'page' || i.type === 'mission');
  }
  if (fuse) return fuse.search(q, { limit: 12 }).map((r) => r.item);
  const s = q.toLowerCase();
  return index.filter((i) => `${i.label} ${i.sub} ${i.tags}`.toLowerCase().includes(s)).slice(0, 12);
}

function draw() {
  const list = $('#palette-list');
  list.innerHTML = results.map((r, i) => {
    const t = TYPE[r.type];
    const thumb = r.photo ? `<img src="${esc(r.photo)}" alt="">` : r.type === 'personagens' ? `<span class="pal-sil">${art.silhouette}</span>` : `<span class="pal-icon"><i class="fa-solid ${t.icon}"></i></span>`;
    return `<li role="option" aria-selected="${i === active}" class="${i === active ? 'active' : ''}" data-i="${i}">
      ${thumb}<span class="pal-text"><strong>${esc(r.label)}</strong><small>${esc(r.sub)}</small></span>
      <span class="pal-type">${r.extra ? `${esc(r.extra)} · ` : ''}${t.label}</span></li>`;
  }).join('') || '<li class="pal-empty">Nada encontrado nos mares… tente outro nome.</li>';
  list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
}

async function choose(r) {
  close();
  if (!r) return;
  if (r.go) { location.hash = r.go; return; }
  const { openCharacter, openDocument } = await import('./pages/biblioteca.js');
  if (r.person) openCharacter(r.person);
  else openDocument(`${TYPE[r.type].label}: ${r.label}`, r.doc, r.type);
}

export async function open(islands) {
  const pal = $('#palette');
  pal.classList.remove('hidden');
  const input = $('#palette-input');
  input.value = '';
  input.focus();
  if (!index) {
    $('#palette-list').innerHTML = '<li class="pal-empty"><i class="fa-solid fa-circle-notch fa-spin"></i> Carregando o Log Pose...</li>';
    try { await buildIndex(islands); } catch (e) { $('#palette-list').innerHTML = `<li class="pal-empty">Erro: ${esc(e.message)}</li>`; return; }
  }
  results = search('');
  active = 0;
  draw();
}

export function close() {
  $('#palette')?.classList.add('hidden');
}

export function invalidateSearch() { index = null; fuse = null; }

export function setupPalette(islands) {
  const pal = document.createElement('div');
  pal.id = 'palette';
  pal.className = 'palette hidden';
  pal.innerHTML = `<div class="palette-card" role="dialog" aria-label="Busca global">
    <div class="palette-head"><i class="fa-solid fa-magnifying-glass"></i>
      <input id="palette-input" placeholder="Buscar personagem, fruta, ilha, navio, busca SQL..." autocomplete="off" aria-label="Buscar">
      <kbd>Esc</kbd></div>
    <ul id="palette-list" role="listbox"></ul>
    <div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span>busca tolerante a erros (Fuse.js)</span></div>
  </div>`;
  document.body.appendChild(pal);
  const input = $('#palette-input');
  input.addEventListener('input', () => { results = search(input.value); active = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
    else if (e.key === 'Escape') close();
  });
  pal.addEventListener('click', (e) => {
    if (e.target === pal) return close();
    const li = e.target.closest('[data-i]');
    if (li) choose(results[Number(li.dataset.i)]);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open(islands); }
  });
}
