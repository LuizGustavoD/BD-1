// Carta Náutica da Migração: as 32 tabelas do PostgreSQL (ilhas espalhadas) navegam
// até as 9 coleções do MongoDB (navios). Clicar num navio mostra o modelo da coleção.
import { api } from '../api.js';
import { esc, $, $$ } from '../utils.js';
import { art, openModal, sfx } from '../ui.js';
import { berryRain } from '../fx.js';
import { poneglyph } from '../poneglyph.js';

const PATTERN_COLORS = [
  ['Polymorphic', '#8e44ad'],
  ['Embedding', '#2f7d4f'],
  ['Extended Reference', '#1d5fa8'],
  ['Bucket', '#c2571a'],
  ['Catálogo Mestre', '#d99a1e'],
];

function patterns(estrategia = '') {
  return PATTERN_COLORS.filter(([p]) => estrategia.toLowerCase().includes(p.toLowerCase().split(' ')[0]))
    .map(([p, c]) => `<span class="pattern" style="--p:${c}">${p}</span>`).join('');
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function render(view) {
  const data = await api.schema();
  const s = data.summary;
  const cols = data.collections;
  const tables = shuffle(cols.flatMap((c, ci) => c.origemSql.map((t) => ({ t, ci }))));

  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Carta Náutica · modelo relacional → modelo de documentos</div>
        <h1 class="page-title">${s.sourceTablesCount} tabelas, ${s.targetCollectionsCount} navios</h1>
        <p class="page-lead">Em BD I o banco tinha ${s.sourceTablesCount} tabelas em 3FN e ${s.sourceViewsCount} view no ${esc(s.sourceEngine)}. Pressione <strong>Zarpar</strong> e veja cada tabela embarcar na coleção do ${esc(s.targetEngine)} que a absorveu. Clique em um navio para ver o documento, os índices e o <code>$jsonSchema</code>.</p>
      </div>
      <div class="btn-group">
        <button class="btn btn-primary" id="btn-sail"><i class="fa-solid fa-sailboat"></i> Zarpar!</button>
        <button class="btn" id="btn-reset"><i class="fa-solid fa-rotate-left"></i> Recomeçar</button>
      </div>
    </div>

    <section class="mig-strip">
      <div><strong>${s.sourceTablesCount} + ${s.sourceViewsCount}</strong><span>tabelas + view (PostgreSQL)</span></div>
      <div><strong>${s.targetCollectionsCount}</strong><span>coleções (MongoDB)</span></div>
      <div><strong>${s.totalDocuments}</strong><span>documentos migrados</span></div>
      <div><strong>${cols.reduce((n, c) => n + c.indexes.length, 0)}</strong><span>índices ativos</span></div>
    </section>

    <section class="old-sea" aria-label="Tabelas do PostgreSQL">
      <div class="sea-label"><i class="fa-solid fa-table"></i> Mar do PostgreSQL (T1)</div>
      <div class="table-islands" id="table-islands">
        ${tables.map(({ t, ci }) => `<span class="tbl" data-ci="${ci}" style="--r:${(Math.random() * 8 - 4).toFixed(1)}deg">${esc(t)}</span>`).join('')}
        <span class="tbl view-tbl" data-view>vw_onepiecedle_characters <small>(view)</small></span>
      </div>
    </section>

    <div class="sail-arrow" aria-hidden="true"><i class="fa-solid fa-arrow-down"></i> ETL em Python (psycopg2 → pymongo)</div>

    <section class="fleet" aria-label="Coleções do MongoDB">
      ${cols.map((c, ci) => `
        <button class="ship-card" data-ship="${ci}">
          <div class="ship-hold">${art.ship}<span class="ship-count" data-count="${ci}">0/${c.origemSql.length}</span></div>
          <strong>${esc(c.name)}</strong>
          <span class="ship-docs">${c.documentCount} docs · ${c.indexes.length} índices${c.hasSchemaValidator ? ' · $jsonSchema' : ''}</span>
          <span class="ship-patterns">${patterns(c.estrategia)}</span>
        </button>`).join('')}
    </section>
    <p class="mig-note" id="mig-note"><i class="fa-solid fa-circle-info"></i> A view <code>vw_onepiecedle_characters</code> (11 JOINs) <strong>afunda</strong>: ela deixa de existir porque o documento de <code>personagens</code> já traz tudo o que o jogo precisa.</p>`;

  let sailing = false;
  const sail = () => {
    if (sailing) return;
    sailing = true;
    const chips = $$('#table-islands .tbl:not([data-view])');
    const counts = cols.map(() => 0);
    chips.forEach((chip, i) => {
      const ci = Number(chip.dataset.ci);
      const target = $(`[data-ship="${ci}"] .ship-hold`).getBoundingClientRect();
      const r = chip.getBoundingClientRect();
      const dx = target.left + target.width / 2 - (r.left + r.width / 2);
      const dy = target.top + target.height / 2 - (r.top + r.height / 2);
      const delay = i * 70;
      chip.style.transitionDelay = `${delay}ms`;
      chip.style.transform = `translate(${dx}px, ${dy}px) scale(0.25)`;
      chip.classList.add('sailing');
      setTimeout(() => {
        counts[ci] += 1;
        const el = $(`[data-count="${ci}"]`);
        el.textContent = `${counts[ci]}/${cols[ci].origemSql.length}`;
        el.closest('.ship-card').classList.add('loaded');
        el.closest('.ship-card').classList.remove('bump'); void el.offsetWidth;
        el.closest('.ship-card').classList.add('bump');
      }, delay + 900);
    });
    const v = $('[data-view]');
    v.style.transitionDelay = `${chips.length * 70}ms`;
    v.classList.add('sunk');
    setTimeout(() => { sfx('DON!!'); berryRain('big'); $('#mig-note').classList.add('show'); }, chips.length * 70 + 1000);
  };
  const reset = () => {
    sailing = false;
    $$('#table-islands .tbl').forEach((c) => { c.style.transitionDelay = '0ms'; c.style.transform = ''; c.classList.remove('sailing', 'sunk'); });
    cols.forEach((c, ci) => { $(`[data-count="${ci}"]`).textContent = `0/${c.origemSql.length}`; });
    $$('.ship-card').forEach((c) => c.classList.remove('loaded', 'bump'));
    $('#mig-note').classList.remove('show');
  };
  $('#btn-sail').addEventListener('click', sail);
  $('#btn-reset').addEventListener('click', reset);

  $$('.ship-card').forEach((btn) => btn.addEventListener('click', () => openShip(cols[Number(btn.dataset.ship)])));
}

function openShip(c) {
  openModal(`Navio ${c.name}`, `
    <div class="ship-detail">
      <p>${esc(c.descricao || '')}</p>
      <div class="ship-patterns" style="margin:.5rem 0 1rem">${patterns(c.estrategia)}</div>
      <div class="grid grid-2">
        <div>
          <h4 class="mini-title"><i class="fa-solid fa-table"></i> Tabelas SQL absorvidas (${c.origemSql.length})</h4>
          <div class="badges">${c.origemSql.map((t) => `<span class="tbl static">${esc(t)}</span>`).join('')}</div>
          <h4 class="mini-title"><i class="fa-solid fa-compass-drafting"></i> Estratégia</h4>
          <p>${esc(c.estrategia)}</p>
        </div>
        <div>
          <h4 class="mini-title"><i class="fa-solid fa-magnifying-glass"></i> Índices (${c.indexes.length})</h4>
          <ul class="idx-list">${c.indexes.map((i) => `<li><code>${esc(i.name)}</code> <small>${esc(i.keys.join(', '))}</small></li>`).join('')}</ul>
          <p style="margin-top:.6rem"><strong>${c.documentCount}</strong> documentos · validador <code>$jsonSchema</code>: ${c.hasSchemaValidator ? '<span class="badge b-ok">ativo</span>' : '<span class="badge b-muted">não</span>'}</p>
        </div>
      </div>
      ${c.validator ? `<details class="validator"><summary><i class="fa-solid fa-shield-halved"></i> Ver regra $jsonSchema</summary><pre class="code-block">${esc(JSON.stringify(c.validator, null, 2))}</pre></details>` : ''}
      <h4 class="mini-title"><i class="fa-solid fa-monument"></i> Documento representativo</h4>
      ${poneglyph(c.sampleDocument, { sealed: true, collection: c.name })}
      <div class="btn-group" style="margin-top:1rem">
        <a class="btn btn-sea" href="#/biblioteca/${esc(c.name)}" data-close-modal><i class="fa-solid fa-book"></i> Abrir na Biblioteca</a>
        <a class="btn" href="#/console/${esc(c.name)}" data-close-modal><i class="fa-solid fa-terminal"></i> Consultar no Den Den Mushi</a>
      </div>
    </div>`, { icon: 'fa-ship' });
}
