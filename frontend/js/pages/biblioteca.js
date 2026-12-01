// Biblioteca de Ohara: uma estante com as 9 coleções. Cada coleção tem seu próprio
// estilo de cartão, e qualquer cartão pode ser "decifrado" para mostrar o documento real.
import { api } from '../api.js';
import { esc, berries, factionClass, fruitClass, hasRealPhoto, debounce, $, $$ } from '../utils.js';
import { art, openModal, closeModal, newsCoo, sfx, wantedPoster, loader, seaKing } from '../ui.js';
import { poneglyph } from '../poneglyph.js';
import { refreshCurrent } from '../main.js';

export const BOOKS = [
  { col: 'personagens', title: 'Personagens', spine: 'Personagens', icon: 'fa-user-ninja', color: '#b3261e', hint: 'Cartazes de procurado' },
  { col: 'akuma_no_mi', title: 'Akuma no Mi', spine: 'Akuma no Mi', icon: 'fa-apple-whole', color: '#8e44ad', hint: 'Enciclopédia das frutas' },
  { col: 'organizacoes', title: 'Organizações', spine: 'Organizações', icon: 'fa-flag', color: '#1d5fa8', hint: 'Bandeiras e hierarquias' },
  { col: 'navios', title: 'Navios', spine: 'Navios', icon: 'fa-ship', color: '#0f4c75', hint: 'Plantas dos navios' },
  { col: 'locais', title: 'Ilhas & Artefatos', spine: 'Ilhas', icon: 'fa-map-location-dot', color: '#2f7d4f', hint: 'Mapas das ilhas' },
  { col: 'poneglyphs', title: 'Poneglyphs', spine: 'Poneglyphs', icon: 'fa-monument', color: '#6d2f2f', hint: 'Pedras indestrutíveis' },
  { col: 'arcos_eventos', title: 'Arcos & Eventos', spine: 'Arcos', icon: 'fa-book-open', color: '#2b1d12', hint: 'Painéis de mangá' },
  { col: 'sistemas_combate', title: 'Combate & Haki', spine: 'Combate', icon: 'fa-hand-fist', color: '#c2571a', hint: 'Pergaminhos de técnicas' },
  { col: 'catalogos_dominio', title: 'Catálogos', spine: 'Catálogos', icon: 'fa-tags', color: '#6b4423', hint: 'Espécies, armas e títulos' },
];

async function loadCollection(col) {
  if (col === 'personagens') return (await api.characters()).items;
  if (col === 'akuma_no_mi') return (await api.fruits()).items;
  if (col === 'catalogos_dominio') {
    const r = await api.query({ collection: 'catalogos_dominio', operation: 'find', filter: {}, sort: { categoria: 1, nome: 1 }, limit: 500 });
    if (!r.success) throw new Error(r.error);
    return r.rawDocuments;
  }
  const w = await api.world();
  return w[col] || [];
}

/* ---------- Cartões por coleção ---------- */
const CARDS = {
  personagens: (c) => wantedPoster(c),
  akuma_no_mi: (f, i) => `<article class="card fruit-card fruit-${esc((f.tipo || '').toLowerCase())}" data-doc="${i}" tabindex="0">
      <div class="fruit-orb" aria-hidden="true"><span></span></div>
      <h3>${esc(f.nome)}</h3>
      <span class="badge ${fruitClass(f.tipo)}">${esc(f.tipo)}</span>
      <p>${esc(f.poder)}</p>
      <small><i class="fa-solid fa-user"></i> ${esc((f.usuarios || []).map((u) => u.nome).join(', ') || 'Usuário desconhecido')}</small>
    </article>`,
  organizacoes: (o, i) => `<article class="card flag-card ${o.tipo === 'Bando' ? 'pirate' : 'gov'}" data-doc="${i}" tabindex="0">
      <div class="flag" aria-hidden="true">${o.tipo === 'Bando' ? art.jollyRoger : art.seagull}</div>
      <h3>${esc(o.nome)}</h3>
      <div class="badges"><span class="badge b-gold">${esc(o.tipo)}</span><span class="badge b-muted">${(o.cargos || []).length} cargos</span>${(o.tripulacoes || []).length ? `<span class="badge b-muted">${o.tripulacoes.length} tripulações</span>` : ''}</div>
      <p>${esc(o.poder || '')}</p>
    </article>`,
  navios: (n, i) => `<article class="card blueprint-card" data-doc="${i}" tabindex="0">
      <div class="bp-ship" aria-hidden="true">${art.ship}</div>
      <h3>${esc(n.nome)}</h3>
      <div class="bp-specs"><span>TIPO: ${esc(n.tipo)}</span><span>CAP: ${esc(n.capacidade)}</span><span>ESTADO: ${esc(n.estado_atual)}</span></div>
      <p>⚓ ${esc(n.tripulacao_vinculada?.organizacao_nome || 'Independente')}</p>
    </article>`,
  locais: (l, i) => `<article class="card map-card" data-doc="${i}" tabindex="0">
      <div class="map-x" aria-hidden="true">✕</div>
      <h3>${esc(l.nome)}</h3>
      <div class="badges"><span class="badge b-marinheiro">${esc(l.mar)}</span><span class="badge b-gold">${esc(l.tipo_local)}</span></div>
      ${(l.artefatos || []).length ? `<p><i class="fa-solid fa-gem"></i> ${l.artefatos.map((a) => esc(a.nome)).join(', ')}</p>` : '<p class="muted">Nenhum artefato registrado</p>'}
    </article>`,
  poneglyphs: (p, i) => `<article class="card stone-card" data-doc="${i}" tabindex="0">
      <div class="stone-glyphs" aria-hidden="true">ΔΞΨ ΩЖЯ ΣΦΛ ΠБД</div>
      <h3>${esc(p.nome)}</h3>
      <div class="badges"><span class="badge ${p.subtipo === 'Rota' ? 'b-pirata' : 'b-paramecia'}">${esc(p.subtipo)}</span><span class="badge b-gold">Relevância ${esc(p.relevancia_historica)}/10</span></div>
      <p>${(p.localizacoes || []).map((l) => esc(l.nome)).join(', ') || 'Local desconhecido'}</p>
    </article>`,
  arcos_eventos: (a, i) => `<article class="card manga-card" data-doc="${i}" tabindex="0">
      <div class="manga-chapter">CAP. ${esc(a.capitulo_inicio)}–${esc(a.capitulo_fim)}</div>
      <h3>${esc(a.nome)}</h3>
      <p>${esc(a.narrativa_principal)}</p>
      <small>${(a.eventos || []).length} evento(s) embutido(s)</small>
    </article>`,
  sistemas_combate: (s, i) => `<article class="card scroll-card" data-doc="${i}" tabindex="0">
      <h3>${esc(s.nome_sistema)}</h3>
      <span class="badge b-gold">${esc(s.categoria_combate)}</span>
      <p>${esc(s.descricao)}</p>
      <small>${(s.tecnicas || []).map((t) => esc(t.nome)).join(' · ') || 'Sem técnicas'}</small>
    </article>`,
  catalogos_dominio: (c, i) => `<article class="card index-card" data-doc="${i}" tabindex="0">
      <span class="badge b-muted">${esc(c.categoria)}</span>
      <h3>${esc(c.nome)}</h3>
      <p>${esc(c.descricao || c.habilidade || c.tipo || '')}</p>
    </article>`,
};

const FILTERS = {
  personagens: { key: (c) => c.tipo_pessoa, options: ['Pirata', 'Marinheiro', 'Revolucionario', 'Civil'] },
  akuma_no_mi: { key: (f) => f.tipo, options: ['Paramecia', 'Logia', 'Zoan'] },
  organizacoes: { key: (o) => o.tipo, options: null },
  catalogos_dominio: { key: (c) => c.categoria, options: null },
  locais: { key: (l) => l.mar, options: null },
};

export async function render(view, params) {
  const col = BOOKS.some((b) => b.col === params[0]) ? params[0] : 'personagens';
  const book = BOOKS.find((b) => b.col === col);

  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Biblioteca de Ohara · coleções do MongoDB</div>
        <h1 class="page-title">Cada livro é uma coleção</h1>
        <p class="page-lead">Escolha um livro na estante. Clique em qualquer cartão para <strong>decifrar</strong> o documento JSON real guardado no MongoDB.</p>
      </div>
    </div>
    <div class="shelf" role="tablist">
      ${BOOKS.map((b) => `<a class="book ${b.col === col ? 'active' : ''}" role="tab" aria-selected="${b.col === col}" href="#/biblioteca/${b.col}" title="Coleção ${b.col}" style="--book:${b.color}">
        <i class="fa-solid ${b.icon}"></i><span>${esc(b.spine || b.title)}</span><code>${b.col.slice(0, 12)}</code></a>`).join('')}
    </div>
    <section class="panel library-panel">
      <div class="toolbar">
        <input class="input" id="lib-search" type="search" placeholder="Procurar em ${esc(book.title)}..." aria-label="Procurar">
        <div class="btn-group" id="lib-filters"></div>
        <span class="badge b-gold" id="lib-count" style="margin-left:auto"></span>
        ${col === 'personagens' || col === 'akuma_no_mi' ? `<button class="btn btn-sm btn-primary" id="lib-add"><i class="fa-solid fa-plus"></i> ${col === 'personagens' ? 'Recrutar' : 'Catalogar fruta'}</button>` : ''}
      </div>
      <div id="lib-grid">${loader(`Abrindo o livro ${book.title}...`)}</div>
    </section>`;

  let items;
  try {
    items = await loadCollection(col);
  } catch (err) {
    $('#lib-grid').innerHTML = seaKing(err);
    return;
  }

  const filter = FILTERS[col];
  let active = 'Todos';
  if (filter) {
    const opts = filter.options || [...new Set(items.map(filter.key).filter(Boolean))].sort();
    $('#lib-filters').innerHTML = ['Todos', ...opts].map((o) => `<button class="chip ${o === 'Todos' ? 'active' : ''}" data-f="${esc(o)}">${esc(o)}</button>`).join('');
  }

  const grid = $('#lib-grid');
  const draw = () => {
    const q = $('#lib-search').value.trim().toLowerCase();
    const list = items
      .map((it, i) => [it, i])
      .filter(([it]) => (active === 'Todos' || filter?.key(it) === active) && (!q || JSON.stringify(it).toLowerCase().includes(q)));
    $('#lib-count').textContent = `${list.length} de ${items.length} documentos`;
    grid.className = col === 'personagens' ? 'poster-wall' : 'card-grid';
    grid.innerHTML = list.map(([it, i]) => CARDS[col](it, i)).join('') || '<p class="empty">Nenhum documento encontrado nesta página do livro.</p>';
  };
  draw();

  $('#lib-search').addEventListener('input', debounce(draw, 150));
  $('#lib-filters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    active = b.dataset.f;
    $$('#lib-filters .chip').forEach((c) => c.classList.toggle('active', c === b));
    draw();
  });
  $('#lib-add')?.addEventListener('click', async () => {
    const { openRecruit } = await import('./recruit.js');
    openRecruit(col === 'personagens' ? 'char' : 'fruit');
  });
  const open = (e) => {
    const person = e.target.closest('[data-person]');
    if (person) return openCharacter(Number(person.dataset.person));
    const card = e.target.closest('[data-doc]');
    if (card) {
      const doc = items[Number(card.dataset.doc)];
      openDocument(`${book.title}: ${doc.nome || doc.nome_sistema || doc._id}`, doc, col);
    }
  };
  grid.addEventListener('click', open);
  grid.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
}

export function openDocument(title, doc, collection) {
  openModal(title, poneglyph(doc, { sealed: true, collection }), { icon: 'fa-monument' });
}

/* ---------- SQL (T1) × Documento (T2): de onde veio cada campo ---------- */
const LINK_COLORS = ['#b3261e', '#1d5fa8', '#2f7d4f', '#8e44ad', '#d99a1e', '#c2571a', '#2a8fbd', '#6b4423', '#9c6b98'];

function miniTable(cols, rows) {
  return `<table class="mini-table"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${
    rows.length ? rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v ?? 'NULL')}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="muted">(0 linhas)</td></tr>`
  }</tbody></table>`;
}

function sqlVsDoc(c) {
  const tipoKey = Object.keys(c.detalhes_tipo || {})[0] || '';
  const det = c.detalhes_tipo?.[tipoKey] || {};
  const id = c.id_pessoa;
  const groups = [
    { field: 'nome, alcunha, genero, status', key: 'pessoa', tables: [['Pessoa', ['id_pessoa', 'nome', 'alcunha', 'genero', 'status'], [[id, c.nome, c.alcunha, c.genero, c.status]]]] },
    { field: `detalhes_tipo.${tipoKey}`, key: 'detalhes_tipo', tables: [[tipoKey ? tipoKey[0].toUpperCase() + tipoKey.slice(1) : 'Subclasse', ['id_pessoa', ...Object.keys(det)], [[id, ...Object.values(det)]]]] },
    { field: 'especie', key: 'especie', tables: [['Especie', ['id_especie', 'nome'], [[c.especie?.id_especie, c.especie?.nome]]]] },
    { field: 'origem', key: 'origem', tables: [['Localizacao', ['id_localizacao', 'nome', 'mar'], [[c.origem?.id_localizacao, c.origem?.terra_natal, c.origem?.mar]]]] },
    { field: 'akuma_no_mi[]', key: 'akuma_no_mi', tables: [['Pessoa_AkumaNoMi', ['id_pessoa', 'id_akuma'], (c.akuma_no_mi || []).map((f) => [id, f.id_akuma])], ['Akuma_no_Mi', ['id_akuma', 'nome', 'tipo'], (c.akuma_no_mi || []).map((f) => [f.id_akuma, f.nome, f.tipo])]] },
    { field: 'titulos[]', key: 'titulos', tables: [['Pessoa_Titulo', ['id_pessoa', 'id_titulo'], (c.titulos || []).map((t) => [id, t.id_titulo])], ['Titulo', ['id_titulo', 'nome'], (c.titulos || []).map((t) => [t.id_titulo, t.nome])]] },
    { field: 'armas[]', key: 'armas', tables: [['Pessoa_Arma', ['id_pessoa', 'id_arma'], (c.armas || []).map((a) => [id, a.id_arma])], ['Arma', ['id_arma', 'nome'], (c.armas || []).map((a) => [a.id_arma, a.nome])]] },
    { field: 'sistemas_combate[]', key: 'sistemas_combate', tables: [['Pessoa_Sistema_Combate', ['id_pessoa', 'id_sistema'], (c.sistemas_combate || []).map((x) => [id, x.id_sistema])]] },
    { field: 'cargos[]', key: 'cargos', tables: [['Pessoa_Cargo', ['id_pessoa', 'id_cargo'], (c.cargos || []).map((g) => [id, g.id_cargo])], ['Cargo', ['id_cargo', 'nome', 'id_organizacao'], (c.cargos || []).map((g) => [g.id_cargo, g.nome, g.organizacao_id])]] },
  ];
  const nTables = groups.reduce((n, g) => n + g.tables.length, 0);
  const docFields = Object.keys(c).filter((k) => k !== '_id');
  const keyOf = (k) => (['nome', 'alcunha', 'genero', 'status'].includes(k) ? 'pessoa' : k);
  const colorOf = (key) => LINK_COLORS[groups.findIndex((g) => g.key === key)] || 'transparent';
  return `<div class="sqldoc">
    <p class="sqldoc-head"><strong>${nTables} tabelas</strong> no PostgreSQL (T1) <i class="fa-solid fa-arrow-right"></i> <strong>1 documento</strong> no MongoDB (T2). Passe o mouse em uma tabela ou campo para ver a ligação.</p>
    <div class="sqldoc-grid">
      <div class="sqldoc-tables">${groups.map((g, i) => `<div class="sql-group" data-link="${g.key}" style="--lc:${LINK_COLORS[i]}">
          <div class="sql-group-field">→ <code>${esc(g.field)}</code></div>
          ${g.tables.map(([name, cols, rows]) => `<div class="sql-table"><div class="sql-table-name"><i class="fa-solid fa-table"></i> ${esc(name)}</div>${miniTable(cols, rows)}</div>`).join('')}
        </div>`).join('')}</div>
      <div class="sqldoc-doc"><div class="sql-table-name"><i class="fa-solid fa-leaf"></i> db.personagens · _id: ${esc(c._id)}</div>
        <ul>${docFields.map((k) => {
          const key = keyOf(k);
          const linked = groups.some((g) => g.key === key);
          const v = c[k];
          const preview = Array.isArray(v) ? `[${v.length} item(s)]` : v && typeof v === 'object' ? '{ ... }' : JSON.stringify(v);
          return `<li ${linked ? `data-link="${key}" style="--lc:${colorOf(key)}"` : ''}><span class="jk">${esc(k)}</span>: <span class="muted">${esc(String(preview).slice(0, 40))}</span></li>`;
        }).join('')}</ul>
      </div>
    </div>
  </div>`;
}

/* ---------- Vivre Card (dossiê do personagem) ---------- */
export async function openCharacter(id) {
  const body = openModal('Vivre Card', loader('Seguindo o Vivre Card...'), { icon: 'fa-id-card' });
  let c;
  try {
    c = (await api.character(id)).character;
  } catch (err) {
    body.innerHTML = seaKing(err);
    return;
  }
  document.querySelector('#modal .modal-head h3').innerHTML = `<i class="fa-solid fa-id-card"></i> Vivre Card: ${esc(c.nome)}`;
  const list = (arr, f, cls) => (arr || []).map((x) => `<span class="badge ${cls}">${esc(f(x))}</span>`).join('') || '<span class="muted">—</span>';
  const photo = hasRealPhoto(c) ? `<img src="${esc(c.foto_url)}" alt="${esc(c.nome)}">` : art.silhouette;
  const tipo = c.tipo_pessoa;
  const det = c.detalhes_tipo?.[tipo === 'Revolucionario' ? 'revolucionario' : tipo?.toLowerCase()] || {};
  body.innerHTML = `
    <div class="tabs-inline">
      <button class="chip active" data-vtab="card"><i class="fa-solid fa-scroll"></i> Vivre Card</button>
      <button class="chip" data-vtab="sql"><i class="fa-solid fa-code-compare"></i> SQL × Documento</button>
      <button class="chip" data-vtab="doc"><i class="fa-solid fa-monument"></i> Documento MongoDB</button>
    </div>
    <div data-vpane="card" class="vivre">
      <div class="vivre-photo">${photo}<div class="vivre-bounty">${Number(c.recompensa) > 0 ? berries(c.recompensa) : 'Sem recompensa'}</div></div>
      <div class="vivre-info">
        <div class="badges"><span class="badge ${factionClass(tipo)}">${esc(tipo)}</span><span class="badge b-muted">${esc(c.status)}</span><span class="badge b-gold">${esc(c.afiliacao_principal || 'Independente')}</span></div>
        <p class="vivre-alias">“${esc(c.alcunha || 'Sem alcunha')}”</p>
        <dl class="vivre-dl">
          <dt>Espécie</dt><dd>${esc(c.especie?.nome || '—')}</dd>
          <dt>Origem</dt><dd>${esc(c.origem?.terra_natal || '?')} · ${esc(c.origem?.mar || '?')}</dd>
          <dt>Detalhes (${esc(tipo)})</dt><dd>${Object.entries(det).map(([k, v]) => `${esc(k)}: <strong>${esc(typeof v === 'number' ? new Intl.NumberFormat('pt-BR').format(v) : v)}</strong>`).join(' · ') || '—'}</dd>
          <dt>Akuma no Mi</dt><dd>${(c.akuma_no_mi || []).map((f) => `<strong>${esc(f.nome)}</strong> <span class="badge ${fruitClass(f.tipo)}">${esc(f.tipo)}</span><br><small>${esc(f.poder)}</small>`).join('<br>') || 'Nenhuma'}</dd>
          <dt>Títulos</dt><dd class="badges">${list(c.titulos, (t) => t.nome, 'b-gold')}</dd>
          <dt>Combate / Haki</dt><dd class="badges">${list(c.sistemas_combate, (s) => s.nome_sistema, 'b-paramecia')}</dd>
          <dt>Armas</dt><dd class="badges">${list(c.armas, (a) => a.nome, 'b-pirata')}</dd>
          <dt>Cargos</dt><dd class="badges">${list(c.cargos, (g) => `${g.nome} · ${g.organizacao_nome || ''}`, 'b-marinheiro')}</dd>
        </dl>
        <p class="captain-note"><i class="fa-solid fa-leaf"></i> No PostgreSQL isto exigia 11 JOINs (view <code>vw_onepiecedle_characters</code>). Aqui é um único <code>findOne({ id_pessoa: ${c.id_pessoa} })</code>.</p>
        ${c.id_pessoa > 74 ? '<button class="btn btn-primary" data-buster><i class="fa-solid fa-bomb"></i> Buster Call (remover do MongoDB)</button>' : ''}
      </div>
    </div>
    <div data-vpane="sql" class="hidden">${sqlVsDoc(c)}</div>
    <div data-vpane="doc" class="hidden">${poneglyph(c, { sealed: false, collection: 'personagens' })}</div>`;
  const sqlPane = body.querySelector('[data-vpane="sql"]');
  const hl = (key) => sqlPane.querySelectorAll('[data-link]').forEach((el) => el.classList.toggle('lit', el.dataset.link === key));
  sqlPane.addEventListener('mouseover', (e) => { const l = e.target.closest('[data-link]'); hl(l ? l.dataset.link : null); });
  sqlPane.addEventListener('mouseleave', () => hl(null));

  body.querySelectorAll('[data-vtab]').forEach((b) => b.addEventListener('click', () => {
    body.querySelectorAll('[data-vtab]').forEach((x) => x.classList.toggle('active', x === b));
    body.querySelectorAll('[data-vpane]').forEach((p) => p.classList.toggle('hidden', p.dataset.vpane !== b.dataset.vtab));
  }));
  body.querySelector('[data-buster]')?.addEventListener('click', async () => {
    if (!confirm(`Buster Call em ${c.nome}? O documento será apagado com deleteOne.`)) return;
    try {
      const r = await api.deleteCharacter(c.id_pessoa);
      closeModal();
      sfx('BOOM!!');
      newsCoo(r.message);
      refreshCurrent();
    } catch (err) {
      newsCoo(err.message, true);
    }
  });
}
