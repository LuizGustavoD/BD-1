// Missões de Marineford: as Buscas 1, 2 e 3 do Trabalho 3 (BD I) agora em MongoDB.
// Para cada missão: SQL (T1) × MQL (T2), tradução cláusula a cláusula, viagem estágio a
// estágio pelo pipeline, Log Pose (explain/índice) e resultado com selo de paridade.
import { api } from '../api.js';
import { esc, berries, compactBerries, $, $$ } from '../utils.js';
import { logPose, loader, seaKing, sfx, art } from '../ui.js';
import { makeChart, destroyCharts, PALETTE } from '../charts.js';
import { berryRain } from '../fx.js';

const SQL_KW = /\b(SELECT|FROM|JOIN|LEFT|ON|WHERE|ORDER BY|GROUP BY|HAVING|WITH|AS|AND|SUM|DESC|ASC)\b/g;

function hlSql(sql) {
  return esc(sql).replace(SQL_KW, '<span class="kw">$1</span>');
}
function hlMql(obj) {
  return esc(JSON.stringify(obj, null, 2)).replace(/(&quot;)?(\$[a-zA-Z]+)(&quot;)?/g, '$1<span class="op">$2</span>$3');
}

function parityStamp(p) {
  if (!p?.checked) return '<div class="stamp stamp-muted">AUDITORIA<br>PENDENTE</div>';
  return p.match
    ? `<div class="stamp stamp-ok" title="Resultado comparado linha a linha com o PostgreSQL original">PARIDADE<br>100%<small>${p.counts?.pg} = ${p.counts?.mongo} linhas</small></div>`
    : '<div class="stamp stamp-bad">DIVERGENTE</div>';
}

function missionPoster(m) {
  return `<a class="mission-poster" href="#/missoes/${m.id}">
    <div class="mp-head">MISSÃO ${m.numero}</div>
    <h3>${esc(m.titulo)}</h3>
    <p>${esc(m.subtitulo)}</p>
    <div class="mp-meta">
      <span><i class="fa-solid fa-link-slash"></i> ${m.joins_sql} JOINs eliminados</span>
      <span><i class="fa-solid fa-route"></i> ${m.stages} estágios</span>
    </div>
    <div class="mp-reward">Recompensa: <strong>${compactBerries(m.recompensa_missao)}</strong></div>
    ${parityStamp(m.parity)}
  </a>`;
}

export async function render(view, params) {
  destroyCharts();
  const { missions } = await api.missions();
  const m = missions.find((x) => x.id === params[0]);
  if (!m) return renderList(view, missions);
  return renderMission(view, m, missions);
}

function renderList(view, missions) {
  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Marineford · Buscas do Trabalho 3 (BD I)</div>
        <h1 class="page-title">Quadro de missões</h1>
        <p class="page-lead">As três buscas do T1 foram reescritas como pipelines de agregação do MongoDB. Cada missão mostra o SQL original, o MQL novo, como cada cláusula foi traduzida e prova que o resultado é idêntico ao do PostgreSQL.</p>
      </div>
    </div>
    <section class="mission-board">${missions.map(missionPoster).join('')}</section>`;
}

async function renderMission(view, m, missions) {
  const others = missions.filter((x) => x.id !== m.id);
  view.innerHTML = `
    <div class="page-head">
      <div>
        <a class="back-link" href="#/missoes"><i class="fa-solid fa-arrow-left"></i> Quadro de missões</a>
        <div class="page-kicker">Missão ${m.numero} · Busca ${m.numero} do T1</div>
        <h1 class="page-title">${esc(m.titulo)}</h1>
        <p class="page-lead">${esc(m.objetivo)}</p>
      </div>
      ${parityStamp(m.parity)}
    </div>

    <section class="grid grid-2">
      <div class="panel">
        <div class="panel-title"><i class="fa-solid fa-scroll"></i> Mapa antigo · SQL (PostgreSQL, T1)</div>
        <p class="panel-sub">${m.joins_sql} JOINs entre tabelas normalizadas</p>
        <pre class="code-block">${hlSql(m.sql)}</pre>
      </div>
      <div class="panel">
        <div class="panel-title"><i class="fa-solid fa-leaf"></i> Mapa novo · MQL (MongoDB, T2)</div>
        <p class="panel-sub"><code>db.${esc(m.collection)}.aggregate([...])</code> · ${m.stages} estágios, 1 coleção</p>
        <pre class="code-block">${hlMql(m.pipeline)}</pre>
      </div>
    </section>

    <h2 class="section-title"><i class="fa-solid fa-language"></i> Tradução da carta (SQL → MQL)</h2>
    <div class="table-wrap"><table class="table translate-table">
      <thead><tr><th>No SQL (T1)</th><th></th><th>No MongoDB (T2)</th><th>Por quê</th></tr></thead>
      <tbody>${m.mapping.map((r) => `<tr><td><code>${esc(r.sql)}</code></td><td>➜</td><td><code>${esc(r.mql)}</code></td><td>${esc(r.why)}</td></tr>`).join('')}</tbody>
    </table></div>

    <h2 class="section-title"><i class="fa-solid fa-route"></i> Viagem pelo pipeline</h2>
    <section class="panel">
      <p class="panel-sub">Cada ilha é um estágio. O número mostra quantos documentos chegam vivos àquele ponto da rota. Clique numa ilha para ver o estágio e um documento de exemplo.</p>
      <div class="btn-group" style="margin-bottom:1rem">
        <button class="btn btn-primary" id="btn-voyage"><i class="fa-solid fa-sailboat"></i> Iniciar viagem</button>
      </div>
      <div class="voyage" id="voyage"></div>
      <div id="stage-detail"></div>
    </section>

    <section class="grid grid-2" style="margin-top:1rem">
      <div class="panel">
        <div class="panel-title"><i class="fa-solid fa-compass"></i> Log Pose · plano de execução</div>
        <div id="explain">${loader('Consultando o Log Pose (explain)...')}</div>
      </div>
      <div class="panel">
        <div class="panel-title"><i class="fa-solid fa-chart-column"></i> Resultado em gráfico</div>
        <div class="chart-box"><canvas id="mission-chart"></canvas></div>
      </div>
    </section>

    <h2 class="section-title"><i class="fa-solid fa-table-list"></i> Tesouro encontrado <span class="badge b-gold" id="run-meta"></span></h2>
    <div id="mission-result">${loader('Executando a missão no MongoDB...')}</div>

    <h2 class="section-title"><i class="fa-solid fa-flag"></i> Outras missões</h2>
    <section class="mission-board small">${others.map(missionPoster).join('')}</section>`;

  // Explain (Log Pose)
  api.missionExplain(m.id).then(({ plan }) => {
    $('#explain').innerHTML = logPose(plan.usesIndex);
    $('#explain .logpose-text').innerHTML = plan.usesIndex
      ? `<strong>Rota firme: ${esc(plan.scan)}</strong><small>O Log Pose aponta para o índice <code>${esc(plan.indexes.join(', '))}</code>. Documentos examinados: ${plan.docsExamined ?? '—'} · chaves: ${plan.keysExamined ?? '—'}.<br>Estágios do plano: ${esc(plan.planStages.join(' → '))}</small>`
      : `<strong>Agulha perdida: ${esc(plan.scan)}</strong><small>Sem índice: a coleção inteira é varrida (${plan.docsExamined ?? '?'} documentos).</small>`;
  }).catch((e) => { $('#explain').innerHTML = seaKing(e); });

  // Resultado
  api.missionRun(m.id).then((r) => {
    $('#run-meta').textContent = `${r.rowCount} linhas · ${r.executionTimeMs} ms`;
    const rows = r.rows;
    const cols = rows.length ? Object.keys(rows[0]) : [];
    $('#mission-result').innerHTML = `<div class="table-wrap"><table class="table"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((row) => `<tr>${cols.map((c) => `<td>${/recompensa/.test(c) && typeof row[c] === 'number' ? berries(row[c]) : esc(row[c])}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
    drawChart(m, rows);
  }).catch((e) => { $('#mission-result').innerHTML = seaKing(e); });

  $('#btn-voyage').addEventListener('click', () => voyage(m));
}

function drawChart(m, rows) {
  const canvas = $('#mission-chart');
  if (m.chart.type === 'group-count') {
    const counts = {};
    rows.forEach((r) => { counts[r[m.chart.label]] = (counts[r[m.chart.label]] || 0) + 1; });
    makeChart(canvas, {
      type: 'bar',
      data: { labels: Object.keys(counts), datasets: [{ label: 'Usuários de fruta', data: Object.values(counts), backgroundColor: '#1d5fa8', borderRadius: 6 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { precision: 0 } } } },
    });
    return;
  }
  const seen = new Set();
  const data = rows.filter((r) => !seen.has(r[m.chart.label]) && seen.add(r[m.chart.label])).slice(0, 12);
  makeChart(canvas, {
    type: 'bar',
    data: { labels: data.map((r) => r[m.chart.label]), datasets: [{ data: data.map((r) => r[m.chart.value]), backgroundColor: data.map((_, i) => PALETTE[i % PALETTE.length]), borderRadius: 6 }] },
    options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => berries(c.raw) } } }, scales: { x: { ticks: { callback: (v) => compactBerries(v) } } } },
  });
}

async function voyage(m) {
  const box = $('#voyage');
  const btn = $('#btn-voyage');
  btn.disabled = true;
  box.innerHTML = loader('Traçando a rota estágio por estágio...');
  let stages;
  try {
    stages = (await api.missionStages(m.id)).stages;
  } catch (e) {
    box.innerHTML = seaKing(e);
    btn.disabled = false;
    return;
  }
  const max = Math.max(...stages.map((s) => s.count), 1);
  box.innerHTML = `<div class="voyage-track">${stages.map((s, i) => `
    <button class="stage-island" data-stage="${i}" style="--h:${Math.max(8, (s.count / max) * 100)}%">
      <span class="stage-count">${s.count}</span>
      <span class="stage-bar"><span></span></span>
      <span class="stage-op">${esc(s.operator === 'collection' ? m.collection : s.operator)}</span>
      <span class="stage-num">${i === 0 ? 'porto' : `estágio ${i}`}</span>
    </button>`).join('')}<div class="voyage-ship">${art.ship}</div></div>`;

  const ship = $('.voyage-ship', box);
  const islands = $$('.stage-island', box);
  for (let i = 0; i < islands.length; i += 1) {
    const isl = islands[i];
    ship.style.left = `${isl.offsetLeft + isl.offsetWidth / 2}px`;
    isl.classList.add('reached');
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 550));
  }
  sfx('DON!!');
  berryRain('small');
  btn.disabled = false;
  btn.innerHTML = '<i class="fa-solid fa-rotate-left"></i> Navegar de novo';
  const show = (i) => {
    islands.forEach((x, j) => x.classList.toggle('active', j === i));
    const s = stages[i];
    $('#stage-detail').innerHTML = `<div class="grid grid-2 stage-detail">
      <div><h4 class="mini-title">${i === 0 ? 'Ponto de partida' : `Estágio ${i}: <code>${esc(s.operator)}</code>`}</h4>
        <pre class="code-block">${hlMql(s.stage)}</pre>
        <p class="muted">${s.count} documento(s) saem desta ilha.</p></div>
      <div><h4 class="mini-title">Exemplo de documento neste ponto</h4><pre class="code-block">${esc(JSON.stringify(s.sample, null, 2))}</pre></div>
    </div>`;
  };
  islands.forEach((x, i) => x.addEventListener('click', () => show(i)));
  show(stages.length - 1);
}
