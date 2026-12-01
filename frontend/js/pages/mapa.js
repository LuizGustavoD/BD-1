// Mapa do Mundo: as ilhas da coleção `locais` e os personagens de `personagens`
// posicionados nos mares de origem (origem.mar / origem.terra_natal).
import { api } from '../api.js';
import { esc, compactBerries, factionClass, hasRealPhoto, $, $$ } from '../utils.js';
import { art } from '../ui.js';
import { openCharacter } from './biblioteca.js';

// Regiões do mapa (viewBox 1000 x 560). Grand Line horizontal, Red Line vertical.
const REGIONS = {
  'North Blue': { x: 30, y: 30, w: 430, h: 170, label: [245, 66] },
  'East Blue': { x: 540, y: 30, w: 430, h: 170, label: [755, 66] },
  'West Blue': { x: 30, y: 362, w: 430, h: 170, label: [245, 516] },
  'South Blue': { x: 540, y: 362, w: 430, h: 170, label: [755, 516] },
  'Grand Line': { x: 30, y: 236, w: 430, h: 90, label: [245, 254] },
  'Novo Mundo': { x: 540, y: 236, w: 430, h: 90, label: [755, 254] },
  'Calm Belt': { x: 30, y: 207, w: 940, h: 22, label: [120, 222] },
  'Red Line': { x: 484, y: 20, w: 32, h: 520, label: [500, 548] },
};

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

function placeIslands(locais) {
  const bySea = {};
  locais.forEach((l) => { (bySea[l.mar] = bySea[l.mar] || []).push(l); });
  const placed = [];
  Object.entries(bySea).forEach(([mar, list]) => {
    const r = REGIONS[mar];
    if (!r) return;
    list.forEach((l, i) => {
      const horizontal = r.w > r.h;
      const slot = (i + 0.5) / list.length;
      const jitter = hash(l.nome) - 0.5;
      const thin = r.h <= 90 && horizontal;
      const x = horizontal ? r.x + 30 + slot * (r.w - 60) : r.x + r.w / 2;
      const y = horizontal
        ? (thin ? r.y + r.h / 2 + 12 + (i % 2 ? 12 : -6) : r.y + 70 + (0.5 + jitter * 0.8) * (r.h - 110))
        : r.y + 40 + slot * (r.h - 80);
      // Em faixas estreitas (Grand Line / Novo Mundo) os nomes alternam acima/abaixo
      const labelBelow = y > 281;
      placed.push({ ...l, x, y, labelBelow, thin });
    });
  });
  return placed;
}

export async function render(view) {
  const [world, { items: chars }] = await Promise.all([api.world(), api.characters()]);
  const islands = placeIslands(world.locais);
  const bySea = {};
  chars.forEach((c) => { const m = c.origem?.mar || '?'; bySea[m] = (bySea[m] || 0) + 1; });

  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Mapa do Mundo · coleções locais + personagens</div>
        <h1 class="page-title">Onde nasceu cada lenda?</h1>
        <p class="page-lead">As ${world.locais.length} ilhas da coleção <code>locais</code> e os ${chars.length} personagens agrupados pelo campo embutido <code>origem.mar</code>. Clique em um mar ou em uma ilha.</p>
      </div>
    </div>
    <section class="world-layout">
      <div class="panel world-panel">
        <svg class="world-map" viewBox="0 0 1000 560" role="img" aria-label="Mapa do mundo de One Piece">
          <defs>
            <pattern id="waves" width="40" height="16" patternUnits="userSpaceOnUse"><path d="M0 8 Q10 2 20 8 T40 8" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/></pattern>
          </defs>
          <rect width="1000" height="560" rx="18" class="ocean"/>
          <rect width="1000" height="560" rx="18" fill="url(#waves)"/>
          ${Object.entries(REGIONS).map(([mar, r]) => `
            <g class="sea ${mar === 'Red Line' ? 'redline' : ''} ${['Grand Line', 'Novo Mundo'].includes(mar) ? 'grandline' : ''} ${mar === 'Calm Belt' ? 'calmbelt' : ''}" data-sea="${esc(mar)}" tabindex="0">
              <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${mar === 'Red Line' ? 6 : 14}"/>
              ${mar === 'Red Line'
                ? `<text x="505" y="150" text-anchor="middle" transform="rotate(-90 505 150)">RED LINE · ${bySea[mar] || 0}</text>`
                : `<text x="${r.label[0]}" y="${r.label[1]}" text-anchor="middle">${esc(mar.toUpperCase())}${bySea[mar] ? ` · ${bySea[mar]}` : ''}</text>`}
            </g>`).join('')}
          <path d="M40 293 Q250 268 480 293 T960 293" class="route" />
          ${islands.map((l) => `
            <g class="map-island ${l.thin ? 'crowded' : ''}" data-island="${esc(l.nome)}" tabindex="0" transform="translate(${l.x.toFixed(1)} ${l.y.toFixed(1)})">
              <title>${esc(l.nome)} · ${esc(l.mar)}</title>
              <ellipse rx="${l.nome === 'Laugh Tale' ? 11 : 8}" ry="${l.nome === 'Laugh Tale' ? 8 : 6}" class="${l.nome === 'Laugh Tale' ? 'laughtale' : ''}"/>
              ${(l.artefatos || []).length ? '<circle r="2.4" cx="6" cy="-6" class="artefact-dot"/>' : ''}
              <text y="${l.labelBelow ? 20 : -11}" text-anchor="middle">${esc(l.nome)}</text>
            </g>`).join('')}
          <g class="compass" transform="translate(930 470)"><circle r="34"/><path d="M0 -30 L7 0 L0 30 L-7 0Z"/><text y="-38" text-anchor="middle">N</text></g>
        </svg>
        <p class="world-hint"><i class="fa-solid fa-hand-pointer"></i> Passe o mouse nas ilhas da Grand Line e do Novo Mundo para ver os nomes.</p>
      </div>
      <aside class="panel world-side" id="world-side">
        <div class="panel-title"><i class="fa-solid fa-compass"></i> Selecione um destino</div>
        <p class="muted">Cada mar mostra quantos personagens nasceram ali. Ilhas com um ponto dourado guardam <strong>artefatos</strong> (embutidos no documento da ilha).</p>
      </aside>
    </section>`;

  const side = $('#world-side');
  const charList = (list) => list.length
    ? `<ul class="born-list">${list.map((c) => `<li data-person="${c.id_pessoa}" tabindex="0">${hasRealPhoto(c) ? `<img src="${esc(c.foto_url)}" alt="">` : `<span class="mini-sil">${art.silhouette}</span>`}<span><strong>${esc(c.nome)}</strong><small><span class="badge ${factionClass(c.tipo_pessoa)}">${esc(c.tipo_pessoa)}</span> ${c.recompensa ? compactBerries(c.recompensa) : ''}</small></span></li>`).join('')}</ul>`
    : '<p class="muted">Nenhum personagem registrado aqui.</p>';

  const showSea = (mar) => {
    $$('.sea').forEach((s) => s.classList.toggle('active', s.dataset.sea === mar));
    const ilhas = world.locais.filter((l) => l.mar === mar);
    const born = chars.filter((c) => c.origem?.mar === mar);
    side.innerHTML = `<div class="panel-title"><i class="fa-solid fa-water"></i> ${esc(mar)}</div>
      <p class="muted"><code>db.personagens.find({ "origem.mar": "${esc(mar)}" })</code> → ${born.length} documento(s)</p>
      <h4 class="mini-title"><i class="fa-solid fa-map-pin"></i> Ilhas (${ilhas.length})</h4>
      <div class="badges">${ilhas.map((l) => `<button class="chip" data-island="${esc(l.nome)}">${esc(l.nome)}</button>`).join('') || '<span class="muted">—</span>'}</div>
      <h4 class="mini-title"><i class="fa-solid fa-users"></i> Nasceram aqui (${born.length})</h4>${charList(born)}`;
  };
  const showIsland = (nome) => {
    const l = world.locais.find((x) => x.nome === nome);
    $$('.map-island').forEach((g) => g.classList.toggle('active', g.dataset.island === nome));
    const born = chars.filter((c) => c.origem?.terra_natal === nome);
    side.innerHTML = `<div class="panel-title"><i class="fa-solid fa-map-location-dot"></i> ${esc(l.nome)}</div>
      <div class="badges"><span class="badge b-marinheiro">${esc(l.mar)}</span><span class="badge b-gold">${esc(l.tipo_local)}</span></div>
      <h4 class="mini-title"><i class="fa-solid fa-gem"></i> Artefatos embutidos (${(l.artefatos || []).length})</h4>
      ${(l.artefatos || []).map((a) => `<p><strong>${esc(a.nome)}</strong><br><small class="muted">${esc(a.descricao || '')}</small></p>`).join('') || '<p class="muted">Nenhum artefato.</p>'}
      <h4 class="mini-title"><i class="fa-solid fa-users"></i> Terra natal de (${born.length})</h4>${charList(born)}
      <button class="btn btn-sm" data-back-sea="${esc(l.mar)}" style="margin-top:.8rem"><i class="fa-solid fa-arrow-left"></i> Ver ${esc(l.mar)}</button>`;
  };

  const handle = (e) => {
    const p = e.target.closest('[data-person]');
    if (p) return openCharacter(Number(p.dataset.person));
    const back = e.target.closest('[data-back-sea]');
    if (back) return showSea(back.dataset.backSea);
    const isl = e.target.closest('[data-island]');
    if (isl) return showIsland(isl.dataset.island);
    const sea = e.target.closest('[data-sea]');
    if (sea) showSea(sea.dataset.sea);
  };
  view.addEventListener('click', handle);
  view.addEventListener('keydown', (e) => { if (e.key === 'Enter') handle(e); });
  showSea('Grand Line');
}
