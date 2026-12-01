// ============================================================================
// ONE PIECE — GRAND LINE NOSQL DATABASE (FRONTEND APP)
// Integração 100% ao vivo com FastAPI + MongoDB (Cloud-First + Local Fallback)
// ============================================================================

const state = {
  stats: null,
  captains: [],
  captainIdx: 0,
  charts: {},
  allCharacters: [],
  allFruits: [],
  worldData: null,
  schemaData: null,
  lastMqlResult: null,
  mqlViewMode: 'table',
  game: {
    mode: 'daily',
    targetId: null,
    tries: 0,
    hints: [],
    hintsRevealed: 0,
    solved: false,
    characters: [],
    history: [],
    streak: Number(localStorage.getItem('op_streak') || 0),
  },
};

// ==================== HELPERS ====================
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBerries(val) {
  const num = Number(val);
  if (isNaN(num)) return String(val || '0 ฿');
  return new Intl.NumberFormat('pt-BR').format(num) + ' ฿';
}

function formatCompactBerries(val) {
  const num = Number(val);
  if (isNaN(num)) return String(val || '0 ฿');
  if (num >= 1e9) return (num / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' B ฿';
  if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + ' M ฿';
  return new Intl.NumberFormat('pt-BR').format(num) + ' ฿';
}

let toastTimer = null;
function showToast(msg, isError = false) {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toast-msg');
  if (!toast || !msgEl) return;
  msgEl.textContent = msg;
  toast.style.borderColor = isError ? '#e11d48' : 'var(--gold)';
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function fruitBadgeClass(tipo) {
  if (tipo === 'Logia') return 'badge-blue';
  if (tipo === 'Zoan') return 'badge-green';
  if (tipo === 'Paramecia') return 'badge-purple';
  return 'badge-gold';
}

function factionBadgeClass(tipo) {
  if (tipo === 'Pirata') return 'badge-red';
  if (tipo === 'Marinheiro') return 'badge-blue';
  if (tipo === 'Revolucionario') return 'badge-gold';
  return 'badge-green';
}

// ==================== MQL PRESETS & SQL COMPARISON ====================
const mqlPresets = {
  q1: {
    collection: 'personagens',
    operation: 'aggregate',
    payload: [
      { $match: { tipos: 'Pirata', 'titulos.nome': 'Shichibukai' } },
      { $project: { _id: 0, personagem: '$nome', alcunha: 1, recompensa: '$detalhes_tipo.pirata.recompensa' } },
      { $sort: { recompensa: -1 } },
    ],
    sql: `SELECT p.nome AS personagem, p.alcunha, pi.recompensa
FROM Pessoa p
JOIN Pirata pi ON pi.id_pessoa = p.id_pessoa
JOIN Pessoa_Titulo pt ON pt.id_pessoa = p.id_pessoa
JOIN Titulo t ON t.id_titulo = pt.id_titulo
WHERE t.nome = 'Shichibukai'
ORDER BY pi.recompensa DESC;`,
    note: `✅ 3 JOINs eliminados!\nNo MongoDB, a especialização 'pirata' e o array 'titulos' vivem embutidos no documento de 'personagens'. Índice composto { "titulos.nome": 1, "recompensa": -1 } resolve a busca em 1 leitura.`,
  },
  q2: {
    collection: 'personagens',
    operation: 'aggregate',
    payload: [
      { $match: { tipos: 'Marinheiro', 'akuma_no_mi.0': { $exists: true } } },
      { $unwind: '$akuma_no_mi' },
      {
        $project: {
          _id: 0,
          patente: '$detalhes_tipo.marinheiro.patente',
          personagem: '$nome',
          alcunha: 1,
          especie: '$especie.nome',
          fruta: '$akuma_no_mi.nome',
          tipo_fruta: '$akuma_no_mi.tipo',
        },
      },
      { $sort: { patente: 1, personagem: 1 } },
    ],
    sql: `SELECT m.patente, p.nome AS personagem, p.alcunha, e.nome AS especie, a.nome AS fruta, a.tipo AS tipo_fruta
FROM Marinheiro m
JOIN Pessoa p ON p.id_pessoa = m.id_pessoa
JOIN Especie e ON e.id_especie = p.id_especie
JOIN Pessoa_AkumaNoMi pa ON pa.id_pessoa = p.id_pessoa
JOIN Akuma_no_Mi a ON a.id_akuma = pa.id_akuma
ORDER BY m.patente, p.nome;`,
    note: `✅ 4 JOINs eliminados!\nEspécie, subdocumento 'marinheiro' e array 'akuma_no_mi' estão embutidos via Extended Reference Pattern. O estágio $unwind desdobra o array de frutas sem cruzar coleções.`,
  },
  q3: {
    collection: 'personagens',
    operation: 'aggregate',
    payload: [
      { $match: { tipos: 'Pirata' } },
      { $unwind: '$cargos' },
      { $match: { 'cargos.organizacao_tipo': 'Bando' } },
      {
        $group: {
          _id: '$cargos.organizacao_id',
          bando: { $first: '$cargos.organizacao_nome' },
          soma_recompensas: { $sum: '$detalhes_tipo.pirata.recompensa' },
          capitaes: {
            $push: {
              $cond: [
                { $eq: ['$cargos.nome', 'Capitao'] },
                { capitao: '$nome', alcunha: '$alcunha', recompensa_capitao: '$detalhes_tipo.pirata.recompensa' },
                '$$REMOVE',
              ],
            },
          },
        },
      },
      { $match: { soma_recompensas: { $gt: 1000000 } } },
      { $unwind: '$capitaes' },
      {
        $project: {
          _id: 0,
          capitao: '$capitaes.capitao',
          alcunha: '$capitaes.alcunha',
          recompensa_capitao: '$capitaes.recompensa_capitao',
          bando: 1,
          soma_recompensas: 1,
        },
      },
      { $sort: { soma_recompensas: -1 } },
    ],
    sql: `WITH soma_bando AS (
  SELECT c.id_organizacao, SUM(pi.recompensa) AS soma_recompensas
  FROM Bando b
  JOIN Cargo c ON c.id_organizacao = b.id_organizacao
  JOIN Pessoa_Cargo pc ON pc.id_cargo = c.id_cargo
  JOIN Pirata pi ON pi.id_pessoa = pc.id_pessoa
  GROUP BY c.id_organizacao
  HAVING SUM(pi.recompensa) > 1000000
)
SELECT cap.nome AS capitao, cap.alcunha, pcap.recompensa AS recompensa_capitao, org.nome AS bando, sb.soma_recompensas
FROM soma_bando sb
JOIN Organizacao org ON org.id_organizacao = sb.id_organizacao
JOIN Cargo cc ON cc.id_organizacao = org.id_organizacao AND cc.nome = 'Capitao'
JOIN Pessoa_Cargo pcc ON pcc.id_cargo = cc.id_cargo
JOIN Pessoa cap ON cap.id_pessoa = pcc.id_pessoa
JOIN Pirata pcap ON pcap.id_pessoa = cap.id_pessoa
ORDER BY sb.soma_recompensas DESC;`,
    note: `✅ CTE + 8 JOINs substituídos por 1 Pipeline de Agregação!\n$group calcula SUM(recompensa) e captura o Capitão no mesmo passo; $match após $group faz exatamente o papel do HAVING > 1.000.000.`,
  },
  akuma: {
    collection: 'akuma_no_mi',
    operation: 'find',
    payload: { filter: {}, projection: { _id: 0 }, sort: { tipo: 1, nome: 1 }, limit: 50 },
    sql: `SELECT id_akuma, nome AS fruta, poder, tipo, limitacoes\nFROM Akuma_no_Mi\nORDER BY tipo, nome;`,
    note: `Catálogo mestre de Akuma no Mi agora já inclui o array 'usuarios' embutido para consulta instantânea.`,
  },
  orgs: {
    collection: 'organizacoes',
    operation: 'find',
    payload: { filter: { tipo: 'Bando' }, projection: { _id: 0, nome: 1, poder: 1, detalhes_tipo: 1, tripulacoes: 1 }, sort: { nome: 1 }, limit: 30 },
    sql: `SELECT o.id_organizacao, o.nome AS bando, o.poder, b.bandeira, b.qtd_tripulacoes\nFROM Organizacao o\nJOIN Bando b ON b.id_organizacao = o.id_organizacao\nWHERE o.tipo = 'Bando';`,
    note: `Organizacao + Bando + Cargo + Tripulacao consolidados em uma única coleção 'organizacoes'.`,
  },
  navios: {
    collection: 'navios',
    operation: 'find',
    payload: { filter: {}, projection: { _id: 0 }, sort: { capacidade: -1 }, limit: 30 },
    sql: `SELECT id_navio, nome, tipo, capacidade, estado_atual\nFROM Navio\nORDER BY estado_atual, capacidade DESC;`,
    note: `Coleção 'navios' enriquecida com referência direta à tripulação e organização vinculada.`,
  },
  poneglyphs: {
    collection: 'poneglyphs',
    operation: 'find',
    payload: { filter: {}, projection: { _id: 0 }, sort: { relevancia_historica: -1 }, limit: 20 },
    sql: `SELECT po.*, h.evento_historico, r.ponto_geografico\nFROM Poneglyph po\nLEFT JOIN Historico h ON h.id_poneglyph = po.id_poneglyph\nLEFT JOIN Rota r ON r.id_poneglyph = po.id_poneglyph;`,
    note: `4 tabelas (Poneglyph, Historico, Rota, Localizacao_Poneglyph) fundidas em documentos polimórficos na coleção 'poneglyphs'.`,
  },
  livre: {
    collection: 'personagens',
    operation: 'find',
    payload: {
      filter: { recompensa: { $gte: 1000000000 } },
      projection: { _id: 0, nome: 1, alcunha: 1, recompensa: 1, afiliacao_principal: 1, 'akuma_no_mi.nome': 1 },
      sort: { recompensa: -1 },
      limit: 20,
    },
    sql: `-- Exemplo equivalente em SQL:\nSELECT p.nome, p.alcunha, pi.recompensa\nFROM Pessoa p JOIN Pirata pi ON pi.id_pessoa = p.id_pessoa\nWHERE pi.recompensa >= 1000000000\nORDER BY pi.recompensa DESC;`,
    note: `Dica: troque a Operação acima para insertOne, updateOne ou deleteOne para testar operações de escrita (CRUD) direto no MongoDB!`,
  },
};

// ==================== TAB 1: STATS, KPIs, WANTED & CHARTS ====================
async function loadDashboardStats() {
  try {
    const res = await fetch('/api/stats');
    const data = await res.json();
    if (!data.success) throw new Error(data.detail || 'Erro ao carregar estatísticas');

    state.stats = data;
    renderConnectionBadge(data.connection);
    renderKPIs(data.kpis);

    state.captains = data.featuredCaptains || [];
    state.captainIdx = 0;
    if (state.captains.length) renderFeaturedCaptain(state.captains[0]);

    renderAllCharts(data);
  } catch (err) {
    console.error('Erro em /api/stats:', err);
    showToast('Falha ao conectar com a API MongoDB.', true);
  }
}

function renderConnectionBadge(conn) {
  const el = document.getElementById('db-connection-badge');
  if (!el || !conn) return;
  const isCloud = conn.mode === 'cloud';
  el.className = `badge-connection ${isCloud ? 'cloud' : 'fallback'}`;
  el.innerHTML = isCloud
    ? `<i class="fa-solid fa-cloud"></i> Atlas Cloud`
    : `<i class="fa-solid fa-server"></i> ${escapeHtml(conn.label || 'Local Fallback')}`;
  el.title = conn.fallback_used
    ? `Fallback Local Ativo (${conn.endpoint}). Motivo Cloud: ${conn.fallback_reason || 'MONGODB_URI não configurada'}`
    : `Conectado ao MongoDB Cloud em ${conn.endpoint}`;
}

function renderKPIs(kpis) {
  if (!kpis) return;
  const set = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
  set('subtitle-collections-count', kpis.totalColecoes);
  set('subtitle-docs-count', kpis.totalDocumentos);
  set('tab-schema-count', kpis.totalColecoes);
  set('schema-header-count', kpis.totalColecoes);

  set('kpi-max-bounty', formatCompactBerries(kpis.maxBandoBounty));
  set('kpi-max-bando', kpis.maxBandoNome);
  set('kpi-total-collections', `${kpis.totalColecoes} Coleções`);
  set('kpi-total-docs', `${kpis.totalDocumentos} docs (${kpis.tabelasMigradas} tabelas migradas)`);
  set('kpi-total-pessoas', `${kpis.totalPessoas} Personagens`);
  set('kpi-total-akuma', `${kpis.totalAkuma} Frutas`);
}

function renderFeaturedCaptain(cap) {
  if (!cap) return;
  const set = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
  const total = state.captains.length || 1;
  set('wanted-captain-counter', `${cap.posicao_ranking} / ${total}`);
  set('wanted-banner-heading', `Capitão em Destaque na Grand Line (#${cap.posicao_ranking} em Recompensa de Bando)`);
  set('wanted-char-name', String(cap.nome || '').toUpperCase());
  set('wanted-char-bounty', new Intl.NumberFormat('pt-BR').format(Number(cap.recompensa || 0)) + '-');

  const img = document.getElementById('wanted-char-img');
  if (img) {
    img.src = cap.foto_url || 'assets/luffy.png';
    img.alt = cap.nome;
  }

  set('wanted-badge-title', `${cap.cargo} (${cap.titulos})`);
  set('wanted-badge-crew', cap.bando);
  set('wanted-badge-fruit', cap.fruta !== 'Nenhuma' ? `${cap.fruta} (${cap.tipo_fruta})` : 'Sem Akuma no Mi');

  const desc = document.getElementById('wanted-desc-text');
  if (desc) {
    const somaStr = formatBerries(cap.soma_recompensas_bando);
    desc.innerHTML = `Detentor do título <strong>${escapeHtml(cap.titulos)}</strong> (${escapeHtml(cap.alcunha ? `"${cap.alcunha}"` : 'Pirata Lendário')}) e líder do bando <strong>${escapeHtml(cap.bando)}</strong> com recompensa acumulada de <strong>${somaStr}</strong>. Documento lido diretamente na coleção <code>personagens</code> do MongoDB (0 JOINs).`;
  }

  set('wanted-stat-bounty', formatBerries(cap.recompensa));
  set('wanted-stat-origin', `${cap.terra_natal} (${cap.mar})`);
  set('wanted-stat-species', cap.especie);
  set('wanted-stat-combat', cap.sistemas_combate);
}

function renderAllCharts(data) {
  const isLight = document.body.classList.contains('theme-parchment');
  const txtColor = isLight ? '#2a1c12' : '#cbd5e1';
  const gridColor = isLight ? 'rgba(154,103,46,0.16)' : 'rgba(148,163,184,0.12)';

  Object.values(state.charts).forEach((ch) => ch.destroy());
  state.charts = {};

  const commonOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: txtColor } } },
    scales: {
      x: { ticks: { color: txtColor }, grid: { color: gridColor } },
      y: { ticks: { color: txtColor }, grid: { color: gridColor } },
    },
  };

  // 1. Busca 3 - Bandos
  const topBandos = (data.busca3 || []).slice(0, 8);
  state.charts.bounty = new Chart(document.getElementById('chartBounty'), {
    type: 'bar',
    data: {
      labels: topBandos.map((r) => r.bando),
      datasets: [{
        label: 'Soma de Recompensas (฿)',
        data: topBandos.map((r) => Number(r.soma_recompensas)),
        backgroundColor: 'rgba(255, 209, 102, 0.78)',
        borderColor: '#d97706',
        borderWidth: 1,
        borderRadius: 6,
      }],
    },
    options: {
      ...commonOpts,
      indexAxis: 'y',
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: txtColor, callback: (v) => formatCompactBerries(v) }, grid: { color: gridColor } },
        y: { ticks: { color: txtColor }, grid: { display: false } },
      },
    },
  });

  // 2. Akuma no Mi por Tipo
  state.charts.akuma = new Chart(document.getElementById('chartAkuma'), {
    type: 'doughnut',
    data: {
      labels: (data.akumaDist || []).map((r) => r.tipo),
      datasets: [{
        data: (data.akumaDist || []).map((r) => r.qtd),
        backgroundColor: ['#c084fc', '#38bdf8', '#34d399', '#f59e0b'],
        borderWidth: 0,
      }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: txtColor } } } },
  });

  // 3. Busca 1 - Shichibukai
  state.charts.shichi = new Chart(document.getElementById('chartShichibukai'), {
    type: 'bar',
    data: {
      labels: (data.busca1 || []).map((r) => r.personagem),
      datasets: [{
        label: 'Recompensa (฿)',
        data: (data.busca1 || []).map((r) => Number(r.recompensa)),
        backgroundColor: 'rgba(225, 29, 72, 0.78)',
        borderColor: '#9f1239',
        borderWidth: 1,
        borderRadius: 6,
      }],
    },
    options: {
      ...commonOpts,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: txtColor }, grid: { display: false } },
        y: { ticks: { color: txtColor, callback: (v) => formatCompactBerries(v) }, grid: { color: gridColor } },
      },
    },
  });

  // 4. Busca 2 - Marinha por Patente
  state.charts.marines = new Chart(document.getElementById('chartMarines'), {
    type: 'bar',
    data: {
      labels: (data.marineDist || []).map((r) => r.patente),
      datasets: [{
        label: 'Usuários de Akuma no Mi',
        data: (data.marineDist || []).map((r) => r.qtd),
        backgroundColor: 'rgba(56, 189, 248, 0.78)',
        borderColor: '#0284c7',
        borderWidth: 1,
        borderRadius: 6,
      }],
    },
    options: { ...commonOpts, plugins: { legend: { display: false } } },
  });

  // 5. Facções
  state.charts.factions = new Chart(document.getElementById('chartFactions'), {
    type: 'polarArea',
    data: {
      labels: (data.factionDist || []).map((r) => r.faccao),
      datasets: [{
        data: (data.factionDist || []).map((r) => r.qtd),
        backgroundColor: ['rgba(225,29,72,0.7)', 'rgba(56,189,248,0.7)', 'rgba(255,209,102,0.75)', 'rgba(52,211,153,0.7)'],
      }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: txtColor } } } },
  });

  // 6. Mares de Origem
  state.charts.seas = new Chart(document.getElementById('chartSeas'), {
    type: 'bar',
    data: {
      labels: (data.seaDist || []).map((r) => r.mar),
      datasets: [{
        label: 'Personagens',
        data: (data.seaDist || []).map((r) => r.qtd),
        backgroundColor: 'rgba(16, 185, 129, 0.75)',
        borderRadius: 6,
      }],
    },
    options: { ...commonOpts, plugins: { legend: { display: false } } },
  });
}

// ==================== TAB 2: ENCICLOPÉDIA DA GRAND LINE ====================
async function loadEncyclopediaCharacters() {
  const search = document.getElementById('enc-char-search')?.value || '';
  const tipo = document.getElementById('enc-char-tipo')?.value || 'Todos';
  const fruta = document.getElementById('enc-char-fruta')?.value || 'Todos';
  const sort = document.getElementById('enc-char-sort')?.value || 'recompensa_desc';

  const params = new URLSearchParams({ search, tipo, fruta_tipo: fruta, sort_by: sort });
  const res = await fetch(`/api/encyclopedia/characters?${params}`);
  const data = await res.json();
  if (!data.success) return;

  if (!search && tipo === 'Todos' && fruta === 'Todos') {
    state.allCharacters = data.items;
    populateArenaSelects(data.items);
  }

  document.getElementById('enc-char-count').textContent = `${data.total} encontrados`;
  const grid = document.getElementById('enc-chars-grid');
  grid.innerHTML = data.items.map((c) => {
    const frutaObj = (c.akuma_no_mi || [])[0];
    return `
      <div class="op-card" onclick="openCharacterDossier(${c.id_pessoa})">
        <div class="op-card-top">
          <img class="op-avatar" src="${escapeHtml(c.foto_url || 'assets/luffy.png')}" alt="${escapeHtml(c.nome)}">
          <div>
            <div class="op-card-title">${escapeHtml(c.nome)}</div>
            <div class="op-card-sub">${escapeHtml(c.alcunha ? `"${c.alcunha}"` : c.afiliacao_principal)}</div>
            <div class="op-card-bounty">${c.recompensa > 0 ? formatBerries(c.recompensa) : 'Sem Recompensa'}</div>
          </div>
        </div>
        <div class="op-card-meta">
          <span class="badge ${factionBadgeClass(c.tipo_pessoa)}">${escapeHtml(c.tipo_pessoa)}</span>
          <span class="badge badge-gold">${escapeHtml(c.afiliacao_principal || 'Independente')}</span>
          ${frutaObj ? `<span class="badge ${fruitBadgeClass(frutaObj.tipo)}"><i class="fa-solid fa-apple-whole"></i> ${escapeHtml(frutaObj.nome)}</span>` : ''}
        </div>
        <div class="op-card-desc">
          <i class="fa-solid fa-compass"></i> ${escapeHtml(c.origem?.terra_natal || '?')} (${escapeHtml(c.origem?.mar || '?')}) • ${escapeHtml(c.especie?.nome || 'Humano')}
        </div>
      </div>
    `;
  }).join('') || '<p style="color:var(--text-muted)">Nenhum personagem encontrado com esses filtros.</p>';
}

async function loadEncyclopediaFruits() {
  const search = document.getElementById('enc-fruit-search')?.value || '';
  const tipo = document.getElementById('enc-fruit-tipo')?.value || 'Todos';
  const params = new URLSearchParams({ search, tipo });
  const res = await fetch(`/api/encyclopedia/fruits?${params}`);
  const data = await res.json();
  if (!data.success) return;

  state.allFruits = data.items;
  document.getElementById('enc-fruit-count').textContent = `${data.total} frutas`;
  document.getElementById('enc-fruits-grid').innerHTML = data.items.map((f) => {
    const users = (f.usuarios || []).map((u) => u.nome).join(', ') || 'Sem usuário registrado';
    return `
      <div class="op-card" onclick='openRawJsonModal("Akuma no Mi: ${escapeHtml(f.nome)}", ${JSON.stringify(f).replace(/'/g, "&apos;")})'>
        <div class="op-card-top">
          <div>
            <div class="op-card-title">${escapeHtml(f.nome)}</div>
            <div class="op-card-sub">Usuário(s): ${escapeHtml(users)}</div>
          </div>
        </div>
        <div class="op-card-meta">
          <span class="badge ${fruitBadgeClass(f.tipo)}">${escapeHtml(f.tipo)}</span>
        </div>
        <div class="op-card-desc"><strong>Poder:</strong> ${escapeHtml(f.poder)}</div>
        <div class="op-card-desc"><strong>Limitações:</strong> ${escapeHtml(f.limitacoes || 'Fraqueza ao mar e Kairoseki')}</div>
      </div>
    `;
  }).join('');
}

async function loadWorldCatalogs() {
  if (state.worldData) return;
  const res = await fetch('/api/encyclopedia/world');
  const data = await res.json();
  if (!data.success) return;
  state.worldData = data;

  document.getElementById('enc-orgs-grid').innerHTML = data.organizacoes.map((o) => `
    <div class="op-card" onclick='openRawJsonModal("Organização: ${escapeHtml(o.nome)}", ${JSON.stringify(o).replace(/'/g, "&apos;")})'>
      <div class="op-card-title">${escapeHtml(o.nome)}</div>
      <div class="op-card-meta">
        <span class="badge badge-gold">${escapeHtml(o.tipo)}</span>
        <span class="badge badge-blue">${(o.cargos || []).length} cargos</span>
        ${(o.tripulacoes || []).length ? `<span class="badge badge-red">${o.tripulacoes.length} tripulação(ões)</span>` : ''}
      </div>
      <div class="op-card-desc"><strong>Poder:</strong> ${escapeHtml(o.poder || '—')}</div>
      <div class="op-card-desc"><strong>Limitações:</strong> ${escapeHtml(o.limitacoes || '—')}</div>
    </div>
  `).join('');

  document.getElementById('enc-ships-grid').innerHTML = data.navios.map((n) => `
    <div class="op-card" onclick='openRawJsonModal("Navio: ${escapeHtml(n.nome)}", ${JSON.stringify(n).replace(/'/g, "&apos;")})'>
      <div class="op-card-title"><i class="fa-solid fa-ship" style="color:var(--gold)"></i> ${escapeHtml(n.nome)}</div>
      <div class="op-card-meta">
        <span class="badge badge-blue">${escapeHtml(n.tipo)}</span>
        <span class="badge badge-green">${escapeHtml(n.estado_atual)}</span>
        <span class="badge badge-gold">Cap: ${n.capacidade}</span>
      </div>
      <div class="op-card-desc"><strong>Tripulação:</strong> ${escapeHtml(n.tripulacao_vinculada?.nome_tripulacao || 'Independente')} (${escapeHtml(n.tripulacao_vinculada?.organizacao_nome || '—')})</div>
    </div>
  `).join('');

  document.getElementById('enc-poneglyphs-grid').innerHTML = data.poneglyphs.map((p) => `
    <div class="op-card" onclick='openRawJsonModal("Poneglyph: ${escapeHtml(p.nome)}", ${JSON.stringify(p).replace(/'/g, "&apos;")})'>
      <div class="op-card-title"><i class="fa-solid fa-monument" style="color:var(--crimson)"></i> ${escapeHtml(p.nome)}</div>
      <div class="op-card-meta">
        <span class="badge ${p.subtipo === 'Rota' ? 'badge-red' : 'badge-purple'}">${escapeHtml(p.subtipo)}</span>
        <span class="badge badge-gold">Relevância: ${p.relevancia_historica}/10</span>
      </div>
      <div class="op-card-desc">${escapeHtml(p.tipo_conteudo)}</div>
      <div class="op-card-desc"><strong>Locais:</strong> ${(p.localizacoes || []).map((l) => l.nome).join(', ') || 'Desconhecido'}</div>
    </div>
  `).join('');

  document.getElementById('enc-locations-grid').innerHTML = data.locais.map((l) => `
    <div class="op-card" onclick='openRawJsonModal("Local: ${escapeHtml(l.nome)}", ${JSON.stringify(l).replace(/'/g, "&apos;")})'>
      <div class="op-card-title"><i class="fa-solid fa-map-pin" style="color:var(--blue)"></i> ${escapeHtml(l.nome)}</div>
      <div class="op-card-meta">
        <span class="badge badge-blue">${escapeHtml(l.mar)}</span>
        <span class="badge badge-gold">${escapeHtml(l.tipo_local)}</span>
        ${(l.artefatos || []).length ? `<span class="badge badge-purple">${l.artefatos.length} artefato(s)</span>` : ''}
      </div>
      ${(l.artefatos || []).length ? `<div class="op-card-desc"><strong>Artefatos:</strong> ${l.artefatos.map((a) => escapeHtml(a.nome)).join(', ')}</div>` : ''}
    </div>
  `).join('');

  document.getElementById('enc-arcs-grid').innerHTML = data.arcos_eventos.map((a) => `
    <div class="op-card" onclick='openRawJsonModal("Arco: ${escapeHtml(a.nome)}", ${JSON.stringify(a).replace(/'/g, "&apos;")})'>
      <div class="op-card-title">${escapeHtml(a.nome)}</div>
      <div class="op-card-meta">
        <span class="badge badge-gold">Caps. ${a.capitulo_inicio} – ${a.capitulo_fim}</span>
        <span class="badge badge-red">${(a.eventos || []).length} evento(s)</span>
      </div>
      <div class="op-card-desc">${escapeHtml(a.narrativa_principal)}</div>
    </div>
  `).join('');

  document.getElementById('enc-combat-grid').innerHTML = data.sistemas_combate.map((s) => `
    <div class="op-card" onclick='openRawJsonModal("Sistema: ${escapeHtml(s.nome_sistema)}", ${JSON.stringify(s).replace(/'/g, "&apos;")})'>
      <div class="op-card-title">${escapeHtml(s.nome_sistema)}</div>
      <div class="op-card-meta">
        <span class="badge badge-purple">${escapeHtml(s.categoria_combate)}</span>
        <span class="badge badge-gold">${(s.tecnicas || []).length} técnica(s)</span>
      </div>
      <div class="op-card-desc">${escapeHtml(s.descricao)}</div>
    </div>
  `).join('');
}

// ==================== DOSSIÊ VIVRE CARD MODAL ====================
async function openCharacterDossier(personId) {
  const res = await fetch(`/api/encyclopedia/characters/${personId}`);
  const data = await res.json();
  if (!data.success) return showToast('Personagem não encontrado.', true);

  const c = data.character;
  document.getElementById('dossier-modal-title').innerHTML = `<i class="fa-solid fa-id-card"></i> Dossiê: ${escapeHtml(c.nome)}`;

  const frutas = (c.akuma_no_mi || []).map((f) => `${f.nome} (${f.tipo}) — ${f.poder}`).join('<br>') || 'Nenhuma';
  const titulos = (c.titulos || []).map((t) => `<span class="badge badge-gold">${escapeHtml(t.nome)}</span>`).join(' ') || '<span class="badge badge-blue">Sem título especial</span>';
  const combate = (c.sistemas_combate || []).map((s) => `<span class="badge badge-purple">${escapeHtml(s.nome_sistema)}</span>`).join(' ') || 'Combate convencional';
  const armas = (c.armas || []).map((a) => `<span class="badge badge-red">${escapeHtml(a.nome)}</span>`).join(' ') || 'Nenhuma arma registrada';

  document.getElementById('dossier-modal-body').innerHTML = `
    <div class="sub-tabs" style="margin-bottom: 1rem;">
      <button class="sub-tab active" onclick="switchDossierView(this, 'dossier-visual')"><i class="fa-solid fa-scroll"></i> Vivre Card</button>
      <button class="sub-tab" onclick="switchDossierView(this, 'dossier-json')"><i class="fa-solid fa-leaf"></i> Documento JSON (MongoDB)</button>
    </div>

    <div id="dossier-visual">
      <div class="dossier-grid">
        <div style="text-align:center;">
          <img src="${escapeHtml(c.foto_url || 'assets/luffy.png')}" alt="${escapeHtml(c.nome)}" style="width:200px;height:220px;object-fit:cover;object-position:top;border-radius:12px;border:3px solid var(--gold);margin-bottom:0.6rem;">
          <div class="op-card-bounty" style="font-size:1.1rem;">${c.recompensa > 0 ? formatBerries(c.recompensa) : 'Sem Recompensa'}</div>
          <div style="margin-top:0.5rem;"><span class="badge ${factionBadgeClass(c.tipo_pessoa)}">${escapeHtml(c.tipo_pessoa)}</span></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:0.65rem;">
          <p><strong>Alcunha:</strong> ${escapeHtml(c.alcunha || '—')}</p>
          <p><strong>Afiliação:</strong> ${escapeHtml(c.afiliacao_principal)} | <strong>Status:</strong> ${escapeHtml(c.status)}</p>
          <p><strong>Espécie:</strong> ${escapeHtml(c.especie?.nome || 'Humano')} | <strong>Origem:</strong> ${escapeHtml(c.origem?.terra_natal || '?')} (${escapeHtml(c.origem?.mar || '?')})</p>
          <p><strong>Akuma no Mi:</strong><br><span style="color:var(--text-muted)">${frutas}</span></p>
          <div><strong>Títulos:</strong><div class="op-card-meta" style="margin-top:0.3rem;">${titulos}</div></div>
          <div><strong>Sistemas de Combate / Haki:</strong><div class="op-card-meta" style="margin-top:0.3rem;">${combate}</div></div>
          <div><strong>Armas:</strong><div class="op-card-meta" style="margin-top:0.3rem;">${armas}</div></div>
          ${c.id_pessoa > 74 ? `<div style="margin-top:0.6rem;"><button class="btn btn-danger btn-sm" onclick="deleteCharacterFromDossier(${c.id_pessoa})"><i class="fa-solid fa-trash"></i> Remover Personagem do MongoDB</button></div>` : ''}
        </div>
      </div>
    </div>

    <div id="dossier-json" class="hidden">
      <pre class="json-output">${escapeHtml(JSON.stringify(c, null, 2))}</pre>
    </div>
  `;

  document.getElementById('modal-dossier').classList.remove('hidden');
}

window.switchDossierView = function (btn, targetId) {
  btn.parentElement.querySelectorAll('.sub-tab').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('dossier-visual').classList.toggle('hidden', targetId !== 'dossier-visual');
  document.getElementById('dossier-json').classList.toggle('hidden', targetId !== 'dossier-json');
};

window.openRawJsonModal = function (title, obj) {
  document.getElementById('dossier-modal-title').innerHTML = `<i class="fa-solid fa-leaf"></i> ${escapeHtml(title)}`;
  document.getElementById('dossier-modal-body').innerHTML = `<pre class="json-output">${escapeHtml(JSON.stringify(obj, null, 2))}</pre>`;
  document.getElementById('modal-dossier').classList.remove('hidden');
};

window.deleteCharacterFromDossier = async function (id) {
  if (!confirm('Remover este personagem do MongoDB?')) return;
  const res = await fetch(`/api/encyclopedia/characters/${id}`, { method: 'DELETE' });
  const data = await res.json();
  if (data.success) {
    document.getElementById('modal-dossier').classList.add('hidden');
    showToast(data.message);
    loadEncyclopediaCharacters();
    loadDashboardStats();
  }
};

// ==================== TAB 3: ARENA VS ====================
function populateArenaSelects(chars) {
  const s1 = document.getElementById('arena-select-1');
  const s2 = document.getElementById('arena-select-2');
  if (!s1 || !s2 || !chars.length) return;
  const opts = chars.map((c) => `<option value="${c.id_pessoa}">${escapeHtml(c.nome)} (${formatCompactBerries(c.recompensa)})</option>`).join('');
  s1.innerHTML = opts;
  s2.innerHTML = opts;
  if (chars.length >= 2) {
    s1.value = chars[0].id_pessoa;
    s2.value = chars[1].id_pessoa;
    renderArenaComparison();
  }
}

async function renderArenaComparison() {
  const id1 = document.getElementById('arena-select-1')?.value;
  const id2 = document.getElementById('arena-select-2')?.value;
  if (!id1 || !id2) return;

  const res = await fetch(`/api/encyclopedia/compare?id1=${id1}&id2=${id2}`);
  const data = await res.json();
  if (!data.success) return;

  const f1 = data.fighter1;
  const f2 = data.fighter2;
  const maxB = Math.max(f1.recompensa || 1, f2.recompensa || 1);

  const renderFighter = (f, isWinner) => {
    const pct = Math.max(4, Math.round(((f.recompensa || 0) / maxB) * 100));
    const fruta = (f.akuma_no_mi || [])[0];
    return `
      <div class="fighter-card ${isWinner ? 'winner' : ''}">
        <div class="fighter-header">
          <img class="fighter-img" src="${escapeHtml(f.foto_url || 'assets/luffy.png')}" alt="${escapeHtml(f.nome)}">
          <div>
            ${isWinner ? '<span class="badge badge-gold" style="margin-bottom:0.3rem;"><i class="fa-solid fa-crown"></i> Maior Recompensa</span>' : ''}
            <h3 style="font-family:var(--font-wanted);font-size:1.6rem;color:var(--gold);">${escapeHtml(f.nome)}</h3>
            <p style="color:var(--text-muted);font-size:0.86rem;">${escapeHtml(f.alcunha ? `"${f.alcunha}"` : f.afiliacao_principal)}</p>
          </div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:0.3rem;">
            <span>Recompensa</span><strong>${formatBerries(f.recompensa)}</strong>
          </div>
          <div class="bounty-bar-bg"><div class="bounty-bar-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="op-card-meta">
          <span class="badge ${factionBadgeClass(f.tipo_pessoa)}">${escapeHtml(f.tipo_pessoa)}</span>
          <span class="badge badge-gold">${escapeHtml(f.afiliacao_principal)}</span>
          <span class="badge badge-blue">${escapeHtml(f.origem?.mar || '?')}</span>
        </div>
        <p class="op-card-desc"><strong>Akuma no Mi:</strong> ${fruta ? `${escapeHtml(fruta.nome)} (${escapeHtml(fruta.tipo)})` : 'Nenhuma'}</p>
        <p class="op-card-desc"><strong>Combate / Haki:</strong> ${(f.sistemas_combate || []).map((s) => escapeHtml(s.nome_sistema)).join(', ') || 'Combate convencional'}</p>
        <p class="op-card-desc"><strong>Armas:</strong> ${(f.armas || []).map((a) => escapeHtml(a.nome)).join(', ') || 'Nenhuma'}</p>
        <p class="op-card-desc"><strong>Títulos:</strong> ${(f.titulos || []).map((t) => escapeHtml(t.nome)).join(' • ') || '—'}</p>
      </div>
    `;
  };

  document.getElementById('arena-result').innerHTML =
    renderFighter(f1, (f1.recompensa || 0) > (f2.recompensa || 0)) +
    renderFighter(f2, (f2.recompensa || 0) > (f1.recompensa || 0));
}

// ==================== TAB 4: CONSOLE MONGODB (MQL) ====================
function loadMqlPreset(key) {
  const preset = mqlPresets[key];
  if (!preset) return;
  document.querySelectorAll('.btn-preset').forEach((b) => b.classList.toggle('active', b.dataset.preset === key));
  document.getElementById('mql-collection-select').value = preset.collection;
  document.getElementById('mql-operation-select').value = preset.operation;
  document.getElementById('custom-mql-input').value = JSON.stringify(preset.payload, null, 2);
  document.getElementById('compare-sql-code').textContent = preset.sql;
  document.getElementById('compare-mql-note').textContent = preset.note;
  executeMqlQuery();
}

async function executeMqlQuery() {
  const collection = document.getElementById('mql-collection-select').value;
  const operation = document.getElementById('mql-operation-select').value;
  const rawText = document.getElementById('custom-mql-input').value.trim();
  const statusBar = document.getElementById('mql-status-bar');
  const statusMsg = document.getElementById('mql-status-msg');

  let parsed;
  try {
    parsed = rawText ? JSON.parse(rawText) : (operation === 'aggregate' ? [] : {});
  } catch (err) {
    statusBar.classList.add('error');
    statusMsg.textContent = `JSON inválido no editor MQL: ${err.message}`;
    return;
  }

  const body = { collection, operation };
  if (operation === 'aggregate') {
    body.pipeline = Array.isArray(parsed) ? parsed : [parsed];
  } else if (operation === 'find') {
    if (parsed.filter || parsed.projection || parsed.sort || parsed.limit) {
      Object.assign(body, parsed);
    } else {
      body.filter = parsed;
    }
  } else if (operation === 'insertOne') {
    body.document = parsed.document || parsed;
  } else if (operation === 'updateOne') {
    body.filter = parsed.filter || {};
    body.update = parsed.update || {};
  } else if (operation === 'deleteOne') {
    body.filter = parsed.filter || parsed;
  }

  try {
    const res = await fetch('/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    state.lastMqlResult = data;

    if (!data.success) {
      statusBar.classList.add('error');
      statusMsg.textContent = `Erro MongoDB (${data.executionTimeMs}ms): ${data.error}`;
      return;
    }

    statusBar.classList.remove('error');
    statusMsg.textContent = `${data.message || 'Executado com sucesso'} (${data.executionTimeMs} ms)`;
    renderMqlResults(data);

    if (['insertOne', 'updateOne', 'deleteOne'].includes(operation)) {
      loadDashboardStats();
      loadNoSqlSchema();
    }
  } catch (err) {
    statusBar.classList.add('error');
    statusMsg.textContent = `Erro de rede: ${err.message}`;
  }
}

function renderMqlResults(data) {
  const thead = document.getElementById('custom-mql-thead');
  const tbody = document.getElementById('custom-mql-tbody');
  const jsonOut = document.getElementById('mql-json-output');

  const cols = data.columns || [];
  const rows = data.rows || [];
  thead.innerHTML = cols.length ? `<tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>` : '';
  tbody.innerHTML = rows.length
    ? rows.map((r) => `<tr>${cols.map((c) => {
        const val = r[c];
        const formatted = (c.includes('recompensa') && typeof val === 'number') ? formatBerries(val) : escapeHtml(val);
        return `<td>${formatted}</td>`;
      }).join('')}</tr>`).join('')
    : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:1.2rem;">${escapeHtml(data.message || 'Sem registros tabulares.')}</td></tr>`;

  jsonOut.textContent = JSON.stringify(data.rawDocuments?.length ? data.rawDocuments : data, null, 2);
}

// ==================== TAB 5: MODELO NOSQL & MIGRAÇÃO ====================
async function loadNoSqlSchema() {
  const res = await fetch('/api/schema');
  const data = await res.json();
  if (!data.success) return;
  state.schemaData = data;

  const s = data.summary;
  document.getElementById('migration-summary-strip').innerHTML = `
    <div class="mig-stat"><strong>${s.sourceTablesCount} + ${s.sourceViewsCount} View</strong><span>PostgreSQL (3FN — T1)</span></div>
    <div class="mig-stat"><strong>➔ ${s.targetCollectionsCount} Coleções</strong><span>MongoDB Orientado a Docs</span></div>
    <div class="mig-stat"><strong>${s.totalDocuments} Docs</strong><span>100% dos Dados Migrados</span></div>
    <div class="mig-stat"><strong>-72%</strong><span>Redução de Estruturas</span></div>
  `;

  document.getElementById('schema-grid-container').innerHTML = data.collections.map((col) => `
    <div class="collection-card">
      <div class="collection-card-header">
        <span class="collection-name"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(col.name)}</span>
        <div class="badge-group">
          <span class="badge badge-gold">${col.documentCount} docs</span>
          ${col.hasSchemaValidator ? '<span class="badge badge-green">$jsonSchema</span>' : ''}
        </div>
      </div>
      <p class="op-card-desc">${escapeHtml(col.descricao)}</p>
      <div>
        <div style="font-size:0.74rem;color:var(--text-muted);margin-bottom:0.3rem;">TABELAS SQL CONSOLIDADAS (${col.origemSql.length}):</div>
        <div class="sql-origin-tags">${col.origemSql.map((t) => `<span class="sql-tag">${escapeHtml(t)}</span>`).join('')}</div>
      </div>
      <div style="font-size:0.78rem;color:var(--text-muted);">
        <strong>Estratégia:</strong> ${escapeHtml(col.estrategia)}<br>
        <strong>Índices (${col.indexes.length}):</strong> ${col.indexes.map((i) => escapeHtml(i.name)).join(', ')}
      </div>
      <div class="collection-actions">
        <button class="btn btn-secondary btn-sm" onclick='openRawJsonModal("Documento Exemplo: ${escapeHtml(col.name)}", ${JSON.stringify(col.sampleDocument).replace(/'/g, "&apos;")})'>
          <i class="fa-solid fa-code"></i> Ver Documento JSON
        </button>
        <button class="btn btn-gold-outline btn-sm" onclick="inspectCollectionInConsole('${escapeHtml(col.name)}')">
          <i class="fa-solid fa-terminal"></i> Abrir no Console
        </button>
      </div>
    </div>
  `).join('');
}

window.inspectCollectionInConsole = function (colName) {
  switchTab('tab-queries');
  document.getElementById('mql-collection-select').value = colName;
  document.getElementById('mql-operation-select').value = 'find';
  document.getElementById('custom-mql-input').value = JSON.stringify({ filter: {}, projection: { _id: 0 }, limit: 25 }, null, 2);
  executeMqlQuery();
};

// ==================== TAB 6: ONEPIECEDLE TURBINADO ====================
async function initOnepiecedle() {
  if (!state.game.characters.length) {
    const res = await fetch('/api/onepiecedle/characters');
    state.game.characters = await res.json();
  }
  document.getElementById('game-streak-counter').textContent = `${state.game.streak} 🔥`;
  await startGameRound(state.game.mode);
}

async function startGameRound(mode) {
  state.game.mode = mode;
  state.game.tries = 0;
  state.game.hints = [];
  state.game.hintsRevealed = 0;
  state.game.solved = false;
  state.game.history = [];

  document.querySelectorAll('.btn-mode').forEach((b) => b.classList.remove('active'));
  document.getElementById(`btn-mode-${mode}`)?.classList.add('active');
  document.getElementById('guesses-list').innerHTML = '';
  document.getElementById('onepiecedle-hints-box').innerHTML = '';
  document.getElementById('onepiecedle-hints-box').classList.add('hidden');
  document.getElementById('onepiecedle-victory-card').classList.add('hidden');
  document.getElementById('fruit-challenge-clue').classList.add('hidden');
  document.getElementById('game-tries-counter').textContent = '0';
  document.getElementById('hint-counter').textContent = '0/3';
  document.getElementById('game-status-pill').textContent = 'Em Andamento';
  document.getElementById('game-status-pill').className = 'badge badge-blue';

  const endpoint = mode === 'daily' ? '/api/onepiecedle/daily' : mode === 'fruit' ? '/api/onepiecedle/fruit-challenge' : '/api/onepiecedle/random';
  const res = await fetch(endpoint);
  const data = await res.json();
  state.game.targetId = data.target_id;

  if (mode === 'fruit' && data.clue) {
    const box = document.getElementById('fruit-challenge-clue');
    box.classList.remove('hidden');
    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:0.6rem;margin-bottom:0.35rem;">
        <span class="badge ${fruitBadgeClass(data.clue.fruta_tipo)}"><i class="fa-solid fa-apple-whole"></i> ${escapeHtml(data.clue.fruta_tipo)}</span>
        <strong style="color:var(--gold);font-size:1.05rem;">${escapeHtml(data.clue.fruta_nome)}</strong>
      </div>
      <p style="font-size:0.88rem;color:var(--text-main);"><strong>Poder:</strong> ${escapeHtml(data.clue.fruta_poder)}</p>
      <p style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;">Quem comeu esta Akuma no Mi?</p>
    `;
  }
}

async function submitGameGuess(charId = null) {
  if (state.game.solved || !state.game.targetId) return;
  const input = document.getElementById('onepiecedle-input');
  const guessName = input.value.trim();
  if (!charId && !guessName) return;

  const res = await fetch('/api/onepiecedle/guess', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_id: state.game.targetId, guess_id: charId, guess_name: charId ? null : guessName }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    return showToast(data.detail || 'Personagem não encontrado.', true);
  }

  input.value = '';
  document.getElementById('autocomplete-list').classList.add('hidden');
  state.game.tries += 1;
  state.game.history.push(data.comparison);
  document.getElementById('game-tries-counter').textContent = state.game.tries;

  const c = data.comparison;
  const arrow = c.bounty.direction === 'higher' ? ' ⬆️' : c.bounty.direction === 'lower' ? ' ⬇️' : '';
  const rowHtml = `
    <div class="guess-row">
      <div class="guess-cell char-cell">
        <strong>${escapeHtml(c.name.value)}</strong>
        <small style="color:var(--text-muted);font-size:0.72rem;">${escapeHtml(c.name.alcunha || '')}</small>
      </div>
      <div class="guess-cell ${c.gender.status}">${escapeHtml(c.gender.value)}</div>
      <div class="guess-cell ${c.species.status}">${escapeHtml(c.species.value)}</div>
      <div class="guess-cell ${c.affiliation.status}">${escapeHtml(c.affiliation.value)}</div>
      <div class="guess-cell ${c.fruit_type.status}">${escapeHtml(c.fruit_type.value)}</div>
      <div class="guess-cell ${c.sea.status}">${escapeHtml(c.sea.value)}</div>
      <div class="guess-cell ${c.bounty.status}">${formatCompactBerries(c.bounty.value)}${arrow}</div>
    </div>
  `;
  document.getElementById('guesses-list').insertAdjacentHTML('afterbegin', rowHtml);

  if (data.is_correct) {
    state.game.solved = true;
    state.game.streak += 1;
    localStorage.setItem('op_streak', String(state.game.streak));
    document.getElementById('game-streak-counter').textContent = `${state.game.streak} 🔥`;
    document.getElementById('game-status-pill').textContent = 'Vitória!';
    document.getElementById('game-status-pill').className = 'badge badge-green';
    const t = data.target_revealed;
    document.getElementById('victory-message').textContent = `Você descobriu ${t.nome} em ${state.game.tries} tentativa(s)!`;
    document.getElementById('victory-character-summary').innerHTML = `
      <strong>${escapeHtml(t.nome)}</strong> (${escapeHtml(t.alcunha || t.afiliacao)}) • ${formatBerries(t.recompensa)} • Fruta: ${escapeHtml(t.fruta)}
    `;
    document.getElementById('onepiecedle-victory-card').classList.remove('hidden');
  }
}

async function revealNextHint() {
  if (!state.game.targetId || state.game.hintsRevealed >= 3) return;
  if (!state.game.hints.length) {
    const res = await fetch(`/api/onepiecedle/hint/${state.game.targetId}`);
    const data = await res.json();
    state.game.hints = data.hints || [];
  }
  const hint = state.game.hints[state.game.hintsRevealed];
  if (!hint) return;
  state.game.hintsRevealed += 1;
  document.getElementById('hint-counter').textContent = `${state.game.hintsRevealed}/3`;
  const box = document.getElementById('onepiecedle-hints-box');
  box.classList.remove('hidden');
  box.insertAdjacentHTML('beforeend', `<div class="hint-item"><strong>${escapeHtml(hint.title)}:</strong> ${escapeHtml(hint.text)}</div>`);
}

// ==================== NAVIGATION & MODALS ====================
function switchTab(tabId) {
  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === tabId));

  if (tabId === 'tab-encyclopedia') {
    loadEncyclopediaCharacters();
    loadEncyclopediaFruits();
    loadWorldCatalogs();
  } else if (tabId === 'tab-arena' && !state.allCharacters.length) {
    loadEncyclopediaCharacters();
  } else if (tabId === 'tab-schema' && !state.schemaData) {
    loadNoSqlSchema();
  } else if (tabId === 'tab-onepiecedle' && !state.game.targetId) {
    initOnepiecedle();
  }
}

function setupEventListeners() {
  // Navegação principal
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Tema Mar Abissal / Pergaminho
  document.getElementById('btn-theme-toggle')?.addEventListener('click', (e) => {
    document.body.classList.toggle('theme-parchment');
    const isParchment = document.body.classList.contains('theme-parchment');
    e.currentTarget.innerHTML = isParchment
      ? '<i class="fa-solid fa-moon"></i> Mar Abissal'
      : '<i class="fa-solid fa-scroll"></i> Pergaminho';
    if (state.stats) renderAllCharts(state.stats);
  });

  // Carrossel de Capitães + Download PNG + Dossiê
  document.getElementById('btn-prev-captain')?.addEventListener('click', () => {
    if (!state.captains.length) return;
    state.captainIdx = (state.captainIdx - 1 + state.captains.length) % state.captains.length;
    renderFeaturedCaptain(state.captains[state.captainIdx]);
  });
  document.getElementById('btn-next-captain')?.addEventListener('click', () => {
    if (!state.captains.length) return;
    state.captainIdx = (state.captainIdx + 1) % state.captains.length;
    renderFeaturedCaptain(state.captains[state.captainIdx]);
  });
  document.getElementById('btn-open-captain-dossier')?.addEventListener('click', () => {
    const cap = state.captains[state.captainIdx];
    if (cap) openCharacterDossier(cap.id_pessoa);
  });
  document.getElementById('btn-download-poster')?.addEventListener('click', async () => {
    const target = document.getElementById('wanted-poster-capture');
    if (!target || typeof html2canvas === 'undefined') return;
    const canvas = await html2canvas(target, { backgroundColor: null, scale: 2, useCORS: true });
    const link = document.createElement('a');
    const cap = state.captains[state.captainIdx];
    link.download = `WANTED_${(cap?.nome || 'pirata').replace(/\s+/g, '_')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Cartaz WANTED baixado em PNG!');
  });

  // Enciclopédia sub-tabs & filtros
  document.querySelectorAll('#encyclopedia-subtabs .sub-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#encyclopedia-subtabs .sub-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('#tab-encyclopedia .sub-panel').forEach((p) => p.classList.toggle('active', p.id === btn.dataset.subtab));
    });
  });

  ['enc-char-search', 'enc-char-tipo', 'enc-char-fruta', 'enc-char-sort'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', loadEncyclopediaCharacters);
  });
  ['enc-fruit-search', 'enc-fruit-tipo'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', loadEncyclopediaFruits);
  });

  // Arena VS
  document.getElementById('arena-select-1')?.addEventListener('change', renderArenaComparison);
  document.getElementById('arena-select-2')?.addEventListener('change', renderArenaComparison);
  document.getElementById('btn-arena-random')?.addEventListener('click', () => {
    if (state.allCharacters.length < 2) return;
    const i1 = Math.floor(Math.random() * state.allCharacters.length);
    let i2 = Math.floor(Math.random() * state.allCharacters.length);
    if (i2 === i1) i2 = (i1 + 1) % state.allCharacters.length;
    document.getElementById('arena-select-1').value = state.allCharacters[i1].id_pessoa;
    document.getElementById('arena-select-2').value = state.allCharacters[i2].id_pessoa;
    renderArenaComparison();
  });

  // Console MQL
  document.querySelectorAll('.btn-preset').forEach((btn) => {
    btn.addEventListener('click', () => loadMqlPreset(btn.dataset.preset));
  });
  document.getElementById('btn-run-mql')?.addEventListener('click', executeMqlQuery);
  document.getElementById('btn-clear-mql')?.addEventListener('click', () => {
    document.getElementById('custom-mql-input').value = '';
  });
  document.getElementById('btn-format-mql')?.addEventListener('click', () => {
    try {
      const el = document.getElementById('custom-mql-input');
      el.value = JSON.stringify(JSON.parse(el.value), null, 2);
    } catch { showToast('JSON inválido para formatar.', true); }
  });
  document.getElementById('custom-mql-input')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') executeMqlQuery();
  });
  document.getElementById('btn-toggle-sql-compare')?.addEventListener('click', () => {
    document.getElementById('sql-compare-panel').classList.toggle('hidden');
  });
  document.getElementById('btn-view-table')?.addEventListener('click', () => {
    document.getElementById('btn-view-table').classList.add('active');
    document.getElementById('btn-view-json').classList.remove('active');
    document.getElementById('mql-table-wrapper').classList.remove('hidden');
    document.getElementById('mql-json-wrapper').classList.add('hidden');
  });
  document.getElementById('btn-view-json')?.addEventListener('click', () => {
    document.getElementById('btn-view-json').classList.add('active');
    document.getElementById('btn-view-table').classList.remove('active');
    document.getElementById('mql-json-wrapper').classList.remove('hidden');
    document.getElementById('mql-table-wrapper').classList.add('hidden');
  });
  document.getElementById('btn-copy-json')?.addEventListener('click', () => {
    navigator.clipboard.writeText(document.getElementById('mql-json-output').textContent);
    showToast('JSON copiado para a área de transferência!');
  });

  // Onepiecedle
  document.getElementById('btn-mode-daily')?.addEventListener('click', () => startGameRound('daily'));
  document.getElementById('btn-mode-random')?.addEventListener('click', () => startGameRound('random'));
  document.getElementById('btn-mode-fruit')?.addEventListener('click', () => startGameRound('fruit'));
  document.getElementById('btn-restart-game')?.addEventListener('click', () => startGameRound(state.game.mode));
  document.getElementById('btn-play-again')?.addEventListener('click', () => startGameRound(state.game.mode === 'daily' ? 'random' : state.game.mode));
  document.getElementById('btn-get-hint')?.addEventListener('click', revealNextHint);
  document.getElementById('btn-submit-guess')?.addEventListener('click', () => submitGameGuess());
  document.getElementById('btn-share-result')?.addEventListener('click', () => {
    const map = { correct: '🟩', partial: '🟨', wrong: '🟥' };
    const lines = state.game.history.map((h) => [h.gender, h.species, h.affiliation, h.fruit_type, h.sea, h.bounty].map((x) => map[x.status] || '⬜').join(''));
    const text = `🏴‍☠️ Onepiecedle Grand Line (${state.game.tries} tentativas)\n${lines.join('\n')}`;
    navigator.clipboard.writeText(text);
    showToast('Resultado copiado! Cole para compartilhar.');
  });

  const opInput = document.getElementById('onepiecedle-input');
  const acList = document.getElementById('autocomplete-list');
  opInput?.addEventListener('input', () => {
    const q = opInput.value.trim().toLowerCase();
    if (!q) { acList.classList.add('hidden'); return; }
    const matches = state.game.characters.filter((c) => c.nome.toLowerCase().includes(q) || (c.alcunha || '').toLowerCase().includes(q)).slice(0, 8);
    if (!matches.length) { acList.classList.add('hidden'); return; }
    acList.innerHTML = matches.map((m) => `<li data-id="${m.id_pessoa}"><span><strong>${escapeHtml(m.nome)}</strong> <small style="color:var(--text-muted)">${escapeHtml(m.alcunha || '')}</small></span><span class="badge badge-gold">${escapeHtml(m.afiliacao)}</span></li>`).join('');
    acList.classList.remove('hidden');
    acList.querySelectorAll('li').forEach((li) => {
      li.addEventListener('click', () => {
        opInput.value = li.querySelector('strong').textContent;
        acList.classList.add('hidden');
        submitGameGuess(Number(li.dataset.id));
      });
    });
  });
  opInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitGameGuess(); });

  // Modais (Recrutar / Fechar)
  const openRecruit = (tab = 'form-char') => {
    document.getElementById('modal-recruit').classList.remove('hidden');
    document.querySelectorAll('[data-recruit-tab]').forEach((b) => b.classList.toggle('active', b.dataset.recruitTab === tab));
    document.getElementById('form-char').classList.toggle('hidden', tab !== 'form-char');
    document.getElementById('form-fruit').classList.toggle('hidden', tab !== 'form-fruit');
  };
  document.getElementById('btn-open-recruit')?.addEventListener('click', () => openRecruit('form-char'));
  document.getElementById('btn-enc-add-char')?.addEventListener('click', () => openRecruit('form-char'));
  document.getElementById('btn-enc-add-fruit')?.addEventListener('click', () => openRecruit('form-fruit'));
  document.querySelectorAll('[data-recruit-tab]').forEach((btn) => {
    btn.addEventListener('click', () => openRecruit(btn.dataset.recruitTab));
  });
  document.querySelectorAll('.modal-close').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById(btn.dataset.close)?.classList.add('hidden'));
  });
  document.querySelectorAll('.modal-overlay').forEach((ov) => {
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.add('hidden'); });
  });

  // Submit Novo Personagem
  document.getElementById('form-char')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      nome: fd.get('nome'),
      alcunha: fd.get('alcunha') || '',
      tipo_pessoa: fd.get('tipo_pessoa'),
      recompensa: Number(fd.get('recompensa') || 0),
      genero: fd.get('genero'),
      especie_nome: fd.get('especie_nome') || 'Humano',
      afiliacao_principal: fd.get('afiliacao_principal') || 'Pirata Independente',
      cargo_nome: fd.get('cargo_nome') || null,
      patente: fd.get('cargo_nome') || null,
      mar: fd.get('mar'),
      terra_natal: fd.get('terra_natal') || fd.get('mar'),
      fruta_nome: fd.get('fruta_nome') || null,
      fruta_tipo: fd.get('fruta_tipo') || null,
      titulos: String(fd.get('titulos') || '').split(',').map((s) => s.trim()).filter(Boolean),
      sistemas_combate: String(fd.get('sistemas_combate') || '').split(',').map((s) => s.trim()).filter(Boolean),
    };
    const res = await fetch('/api/encyclopedia/characters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.success) {
      e.target.reset();
      document.getElementById('modal-recruit').classList.add('hidden');
      showToast(data.message);
      loadDashboardStats();
      loadEncyclopediaCharacters();
      loadNoSqlSchema();
    } else {
      showToast(data.detail || 'Erro ao cadastrar personagem.', true);
    }
  });

  // Submit Nova Akuma no Mi
  document.getElementById('form-fruit')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      nome: fd.get('nome'),
      tipo: fd.get('tipo'),
      poder: fd.get('poder'),
      limitacoes: fd.get('limitacoes') || 'Fraqueza ao mar e Kairoseki',
    };
    const res = await fetch('/api/encyclopedia/fruits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.success) {
      e.target.reset();
      document.getElementById('modal-recruit').classList.add('hidden');
      showToast(data.message);
      loadDashboardStats();
      loadEncyclopediaFruits();
      loadNoSqlSchema();
    } else {
      showToast(data.detail || 'Erro ao catalogar fruta.', true);
    }
  });
}

// ==================== BOOTSTRAP ====================
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  loadDashboardStats();
  loadMqlPreset('q1');
  loadNoSqlSchema();
});
