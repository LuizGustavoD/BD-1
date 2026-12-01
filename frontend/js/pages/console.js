// Den Den Mushi: console MQL ao vivo (find, aggregate, insertOne, updateOne, deleteOne).
import { api } from '../api.js';
import { esc, berries, $, $$ } from '../utils.js';
import { newsCoo, sfx } from '../ui.js';
import { poneglyph } from '../poneglyph.js';

const EXTRA_PRESETS = {
  bilionarios: {
    label: 'Recompensas ≥ 1 bi', collection: 'personagens', operation: 'find',
    payload: { filter: { recompensa: { $gte: 1000000000 } }, projection: { _id: 0, nome: 1, alcunha: 1, recompensa: 1, afiliacao_principal: 1 }, sort: { recompensa: -1 }, limit: 20 },
  },
  logia: {
    label: 'Frutas Logia', collection: 'akuma_no_mi', operation: 'find',
    payload: { filter: { tipo: 'Logia' }, projection: { _id: 0, nome: 1, poder: 1, 'usuarios.nome': 1 }, sort: { nome: 1 } },
  },
  bandos: {
    label: 'Bandos e cargos', collection: 'organizacoes', operation: 'find',
    payload: { filter: { tipo: 'Bando' }, projection: { _id: 0, nome: 1, 'detalhes_tipo.bando': 1, 'cargos.nome': 1 }, sort: { nome: 1 } },
  },
  texto: {
    label: 'Busca $text', collection: 'personagens', operation: 'find',
    payload: { filter: { $text: { $search: 'Haki' } }, projection: { _id: 0, nome: 1, alcunha: 1 }, limit: 20 },
  },
  insert: {
    label: 'insertOne (Recrutar)', collection: 'catalogos_dominio', operation: 'insertOne',
    payload: { document: { _id: 'titulo_teste', categoria: 'titulo', nome: 'Rei dos Piratas (teste)', descricao: 'Inserido pelo Den Den Mushi' } },
  },
  update: {
    label: 'updateOne (Promover)', collection: 'catalogos_dominio', operation: 'updateOne',
    payload: { filter: { _id: 'titulo_teste' }, update: { $set: { descricao: 'Atualizado pelo Den Den Mushi' } } },
  },
  delete: {
    label: 'deleteOne (Buster Call)', collection: 'catalogos_dominio', operation: 'deleteOne',
    payload: { filter: { _id: 'titulo_teste' } },
  },
};

const OP_HINTS = {
  find: '{ "filter": {...}, "projection": {...}, "sort": {...}, "limit": 50 }',
  aggregate: '[ { "$match": {...} }, { "$group": {...} } ]',
  insertOne: '{ "document": { ... } }',
  updateOne: '{ "filter": {...}, "update": { "$set": {...} } }',
  deleteOne: '{ "filter": {...} }',
};

let last = null;
let viewMode = 'table';

export async function render(view, params) {
  const [schema, { missions }] = await Promise.all([api.schema(), api.missions()]);
  const collections = schema.collections;
  const presets = {};
  missions.forEach((m) => { presets[m.id] = { label: `Busca ${m.numero}`, collection: m.collection, operation: 'aggregate', payload: m.pipeline, mission: m }; });
  Object.assign(presets, EXTRA_PRESETS);
  const startCol = collections.some((c) => c.name === params[0]) ? params[0] : 'personagens';

  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Den Den Mushi · console MQL ao vivo</div>
        <h1 class="page-title">Fale direto com o MongoDB</h1>
        <p class="page-lead">Escolha uma coleção e uma operação, escreva o JSON e pressione <kbd>Ctrl</kbd>+<kbd>Enter</kbd>. As operações de escrita alteram o banco de verdade; o <strong>deleteOne</strong> pede confirmação (Buster Call).</p>
      </div>
    </div>
    <section class="console-layout">
      <div class="panel console-panel">
        <div class="presets">
          <span class="muted">Chamadas rápidas:</span>
          ${Object.entries(presets).map(([k, p]) => `<button class="chip ${p.mission ? 'mission-chip' : ''}" data-preset="${k}">${esc(p.label)}</button>`).join('')}
        </div>
        <details class="haki-builder" open>
          <summary><i class="fa-solid fa-hand-sparkles"></i> Construtor Haki: monte a consulta sem digitar</summary>
          <div class="hb-row"><span>Facção</span>${['Pirata', 'Marinheiro', 'Revolucionario', 'Civil'].map((t) => `<button class="chip" data-hb="tipos" data-v="${t}">${t}</button>`).join('')}</div>
          <div class="hb-row"><span>Fruta</span>${['Paramecia', 'Logia', 'Zoan'].map((t) => `<button class="chip" data-hb="fruta" data-v="${t}">${t}</button>`).join('')}<button class="chip" data-hb="fruta" data-v="Nenhuma">Sem fruta</button></div>
          <div class="hb-row"><span>Mar</span>${['East Blue', 'West Blue', 'North Blue', 'South Blue', 'Grand Line', 'Novo Mundo'].map((t) => `<button class="chip" data-hb="mar" data-v="${t}">${t}</button>`).join('')}</div>
          <div class="hb-row"><span>Haki</span><button class="chip" data-hb="haki" data-v="1">Usa algum Haki</button><button class="chip" data-hb="haki" data-v="rei">Haki do Rei</button></div>
          <div class="hb-row hb-range"><span>Recompensa ≥</span><input type="range" id="hb-bounty" min="0" max="5000" step="100" value="0" aria-label="Recompensa mínima em milhões"><b id="hb-bounty-v">0</b></div>
          <div class="hb-row"><span>Ordenar</span><button class="chip active" data-hb="sort" data-v="recompensa">Recompensa ↓</button><button class="chip" data-hb="sort" data-v="nome">Nome A→Z</button></div>
        </details>
        <div class="console-controls">
          <label class="field">Coleção
            <select class="select" id="q-col">${collections.map((c) => `<option value="${c.name}" ${c.name === startCol ? 'selected' : ''}>${c.name} (${c.documentCount})</option>`).join('')}</select>
          </label>
          <label class="field">Operação
            <select class="select" id="q-op">${Object.keys(OP_HINTS).map((o) => `<option>${o}</option>`).join('')}</select>
          </label>
        </div>
        <div class="snail-screen">
          <div class="snail-bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><code id="q-sig">db.${startCol}.find()</code></div>
          <textarea class="textarea" id="q-text" spellcheck="false" aria-label="Consulta MQL"></textarea>
        </div>
        <div class="field-chips" id="field-chips"></div>
        <div class="btn-group" style="margin-top:.8rem">
          <button class="btn btn-primary" id="q-run"><i class="fa-solid fa-phone-volume"></i> Puru puru! (Executar)</button>
          <button class="btn" id="q-format"><i class="fa-solid fa-align-left"></i> Formatar</button>
          <button class="btn btn-ghost" id="q-clear"><i class="fa-solid fa-eraser"></i> Limpar</button>
        </div>
        <div id="q-compare"></div>
      </div>
      <div class="panel">
        <div class="toolbar" style="margin-bottom:.6rem">
          <div class="panel-title" style="margin:0"><i class="fa-solid fa-satellite-dish"></i> Resposta</div>
          <div class="btn-group" style="margin-left:auto">
            <button class="chip active" data-mode="table">Tabela</button>
            <button class="chip" data-mode="json">Documentos</button>
          </div>
        </div>
        <div class="status-line" id="q-status">Aguardando chamada...</div>
        <div id="q-out"></div>
      </div>
    </section>`;

  const colSel = $('#q-col');
  const opSel = $('#q-op');
  const text = $('#q-text');

  const sig = () => {
    $('#q-sig').textContent = `db.${colSel.value}.${opSel.value}()`;
    text.placeholder = OP_HINTS[opSel.value];
    const col = collections.find((c) => c.name === colSel.value);
    const keys = col?.sampleDocument ? Object.keys(col.sampleDocument) : [];
    $('#field-chips').innerHTML = keys.length ? `<span class="muted">Campos:</span> ${keys.map((k) => `<button class="field-chip" data-field="${esc(k)}">${esc(k)}</button>`).join('')}` : '';
  };
  colSel.addEventListener('change', sig);
  opSel.addEventListener('change', sig);
  $('#field-chips').addEventListener('click', (e) => {
    const f = e.target.closest('[data-field]');
    if (!f) return;
    const pos = text.selectionStart ?? text.value.length;
    text.setRangeText(`"${f.dataset.field}"`, pos, text.selectionEnd ?? pos, 'end');
    text.focus();
  });

  const loadPreset = (key) => {
    const p = presets[key];
    $$('[data-preset]').forEach((b) => b.classList.toggle('active', b.dataset.preset === key));
    colSel.value = p.collection;
    opSel.value = p.operation;
    text.value = JSON.stringify(p.payload, null, 2);
    sig();
    $('#q-compare').innerHTML = p.mission
      ? `<details class="compare-box" open><summary><i class="fa-solid fa-scroll"></i> SQL original do T1 (${p.mission.joins_sql} JOINs)</summary><pre class="code-block">${esc(p.mission.sql)}</pre><a href="#/missoes/${p.mission.id}">Ver a missão completa →</a></details>`
      : '';
    run();
  };
  $$('[data-preset]').forEach((b) => b.addEventListener('click', () => loadPreset(b.dataset.preset)));

  $('#q-run').addEventListener('click', run);
  $('#q-format').addEventListener('click', () => {
    try { text.value = JSON.stringify(JSON.parse(text.value), null, 2); } catch (e) { newsCoo(`JSON inválido: ${e.message}`, true); }
  });
  $('#q-clear').addEventListener('click', () => { text.value = ''; text.focus(); });
  text.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } });
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    viewMode = b.dataset.mode;
    $$('[data-mode]').forEach((x) => x.classList.toggle('active', x === b));
    draw();
  }));

  // ----- Construtor Haki: cada clique reescreve o find() e executa -----
  const hb = { tipos: new Set(), fruta: new Set(), mar: new Set(), haki: new Set(), sort: 'recompensa' };
  let hbTimer;
  const buildHaki = () => {
    const filter = {};
    if (hb.tipos.size) filter.tipos = { $in: [...hb.tipos] };
    const frutas = [...hb.fruta].filter((f) => f !== 'Nenhuma');
    if (hb.fruta.has('Nenhuma') && !frutas.length) filter.akuma_no_mi = { $size: 0 };
    else if (frutas.length) filter['akuma_no_mi.tipo'] = { $in: frutas };
    if (hb.mar.size) filter['origem.mar'] = { $in: [...hb.mar] };
    if (hb.haki.has('rei')) filter['sistemas_combate.nome_sistema'] = 'Haki do Rei';
    else if (hb.haki.has('1')) filter['sistemas_combate.nome_sistema'] = { $regex: '^Haki' };
    const min = Number($('#hb-bounty').value) * 1e6;
    if (min > 0) filter.recompensa = { $gte: min };
    colSel.value = 'personagens';
    opSel.value = 'find';
    text.value = JSON.stringify({
      filter,
      projection: { _id: 0, nome: 1, alcunha: 1, tipo_pessoa: 1, recompensa: 1, 'origem.mar': 1, 'akuma_no_mi.nome': 1 },
      sort: hb.sort === 'nome' ? { nome: 1 } : { recompensa: -1 },
      limit: 50,
    }, null, 2);
    sig();
    $$('[data-preset]').forEach((b) => b.classList.remove('active'));
    $('#q-compare').innerHTML = '';
    clearTimeout(hbTimer);
    hbTimer = setTimeout(run, 250);
  };
  $('.haki-builder').addEventListener('click', (e) => {
    const b = e.target.closest('[data-hb]');
    if (!b) return;
    const k = b.dataset.hb;
    if (k === 'sort') {
      hb.sort = b.dataset.v;
      $$('[data-hb="sort"]').forEach((x) => x.classList.toggle('active', x === b));
    } else {
      const set = hb[k];
      if (set.has(b.dataset.v)) set.delete(b.dataset.v); else set.add(b.dataset.v);
      b.classList.toggle('active', set.has(b.dataset.v));
    }
    buildHaki();
  });
  $('#hb-bounty').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('#hb-bounty-v').textContent = v >= 1000 ? `${(v / 1000).toFixed(1)} bi ฿` : `${v} mi ฿`;
    buildHaki();
  });

  sig();
  if (params[0]) {
    opSel.value = 'find';
    text.value = JSON.stringify({ filter: {}, limit: 20 }, null, 2);
    run();
  } else {
    loadPreset('busca1');
  }
}

async function run() {
  const collection = $('#q-col').value;
  const operation = $('#q-op').value;
  const raw = $('#q-text').value.trim();
  const status = $('#q-status');
  let parsed;
  try {
    parsed = raw ? JSON.parse(raw) : (operation === 'aggregate' ? [] : {});
  } catch (e) {
    status.className = 'status-line error';
    status.textContent = `O caracol não entendeu: JSON inválido (${e.message})`;
    return;
  }
  const body = { collection, operation };
  if (operation === 'aggregate') body.pipeline = Array.isArray(parsed) ? parsed : [parsed];
  else if (operation === 'find') {
    if (parsed.filter || parsed.projection || parsed.sort || parsed.limit) Object.assign(body, parsed);
    else body.filter = parsed;
  } else if (operation === 'insertOne') body.document = parsed.document || parsed;
  else if (operation === 'updateOne') { body.filter = parsed.filter || {}; body.update = parsed.update || {}; }
  else if (operation === 'deleteOne') {
    body.filter = parsed.filter || parsed;
    if (!confirm(`⚠ BUSTER CALL!\nApagar 1 documento de "${collection}" com o filtro:\n${JSON.stringify(body.filter)}\n\nConfirmar?`)) return;
  }

  status.className = 'status-line';
  status.textContent = 'Puru puru puru... chamando o MongoDB';
  const r = await api.query(body);
  last = r;
  if (!r.success) {
    status.className = 'status-line error';
    status.textContent = `Rei do Mar! ${r.error}`;
    $('#q-out').innerHTML = '';
    return;
  }
  status.className = 'status-line ok';
  status.textContent = `Gotcha! ${r.message || ''} (${r.executionTimeMs} ms)`;
  if (['insertOne', 'updateOne', 'deleteOne'].includes(operation)) {
    api.invalidate();
    if (operation === 'deleteOne' && r.rowCount) sfx('BOOM!!');
    else if (r.rowCount) sfx('DON!!');
    newsCoo(r.message);
  }
  draw();
}

function draw() {
  const out = $('#q-out');
  if (!out || !last?.success) return;
  if (viewMode === 'json') {
    const docs = last.rawDocuments?.length ? last.rawDocuments : [last];
    out.innerHTML = docs.slice(0, 30).map((d) => poneglyph(d, { sealed: false })).join('<div style="height:.6rem"></div>');
    return;
  }
  const cols = last.columns || [];
  const rows = last.rows || [];
  out.innerHTML = rows.length
    ? `<div class="table-wrap"><table class="table"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${c.includes('recompensa') && typeof r[c] === 'number' ? berries(r[c]) : esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    : `<p class="empty">${esc(last.message || 'Sem documentos.')}</p>`;
}
