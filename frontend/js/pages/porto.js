// Porto de Partida: diário de bordo (KPIs), capitães mais procurados e relatórios do navegador.
import { api } from '../api.js';
import { esc, berries, compactBerries, hasRealPhoto, $ } from '../utils.js';
import { art, newsCoo } from '../ui.js';
import { makeChart, destroyCharts, PALETTE } from '../charts.js';
import { openCharacter } from './biblioteca.js';

let captains = [];
let idx = 0;

const DESTINOS = [
  { href: '#/migracao', icon: 'fa-map', title: 'Carta Náutica', text: 'Veja as 32 tabelas do PostgreSQL navegarem até as 9 coleções do MongoDB, com o padrão de modelagem de cada uma.' },
  { href: '#/biblioteca', icon: 'fa-book', title: 'Biblioteca de Ohara', text: 'Explore cada coleção e decifre os documentos JSON reais: embedding, referências e polimorfismo destacados.' },
  { href: '#/missoes', icon: 'fa-flag', title: 'Missões de Marineford', text: 'As Buscas 1, 2 e 3 do T1: SQL × MQL, execução estágio por estágio, índice usado e paridade com o PostgreSQL.' },
  { href: '#/console', icon: 'fa-terminal', title: 'Den Den Mushi', text: 'Console MQL ao vivo: find, aggregate, insertOne, updateOne e deleteOne (o Buster Call).' },
];

function captainCard(cap) {
  const photo = hasRealPhoto(cap) ? `<img src="${esc(cap.foto_url)}" alt="${esc(cap.nome)}" crossorigin="anonymous">` : art.silhouette;
  return `
    <div class="captain-stage">
      <div class="wanted big" id="captain-poster">
        <div class="wanted-h">WANTED</div>
        <div class="wanted-photo">${photo}</div>
        <div class="wanted-doa">DEAD OR ALIVE</div>
        <div class="wanted-name">${esc(cap.nome)}</div>
        <div class="wanted-bounty"><span class="berry">฿</span>${new Intl.NumberFormat('pt-BR').format(Number(cap.recompensa || 0))}-</div>
        <div class="wanted-marine">MARINE</div>
      </div>
      <div class="captain-info">
        <div class="page-kicker">#${cap.posicao_ranking} entre os bandos mais perigosos (Busca 3)</div>
        <h2 class="captain-name">${esc(cap.nome)}</h2>
        <p class="captain-alias">“${esc(cap.alcunha || 'Pirata lendário')}” · Capitão de <strong>${esc(cap.bando)}</strong></p>
        <dl class="captain-facts">
          <div><dt>Recompensa do bando</dt><dd>${berries(cap.soma_recompensas_bando)}</dd></div>
          <div><dt>Akuma no Mi</dt><dd>${cap.fruta !== 'Nenhuma' ? `${esc(cap.fruta)} (${esc(cap.tipo_fruta)})` : 'Nenhuma'}</dd></div>
          <div><dt>Origem</dt><dd>${esc(cap.terra_natal)} · ${esc(cap.mar)}</dd></div>
          <div><dt>Combate</dt><dd>${esc(cap.sistemas_combate)}</dd></div>
        </dl>
        <p class="captain-note"><i class="fa-solid fa-leaf"></i> Tudo isso veio de <strong>1 documento</strong> da coleção <code>personagens</code>: 0 JOINs.</p>
        <div class="btn-group">
          <button class="btn btn-icon" data-cap="-1" aria-label="Capitão anterior"><i class="fa-solid fa-chevron-left"></i></button>
          <span class="captain-counter">${idx + 1} / ${captains.length}</span>
          <button class="btn btn-icon" data-cap="1" aria-label="Próximo capitão"><i class="fa-solid fa-chevron-right"></i></button>
          <button class="btn btn-sea" data-open="${cap.id_pessoa}"><i class="fa-solid fa-id-card"></i> Vivre Card</button>
          <button class="btn" data-download><i class="fa-solid fa-download"></i> Baixar cartaz</button>
        </div>
      </div>
    </div>`;
}

export async function render(view) {
  destroyCharts();
  const s = await api.stats();
  const k = s.kpis;
  captains = s.featuredCaptains || [];
  idx = 0;

  view.innerHTML = `
    <section class="hero">
      <div class="hero-text">
        <div class="page-kicker">Diário de bordo · Banco de Dados II</div>
        <h1 class="page-title">O banco de One Piece zarpou do PostgreSQL para o MongoDB</h1>
        <p class="page-lead">Cada ilha desta rota mostra uma parte da migração: o novo modelo de documentos, as coleções, as buscas do T1 reescritas em MQL e a aplicação funcionando sobre o banco novo.</p>
        <div class="btn-group" style="margin-top:1rem">
          <a class="btn btn-primary" href="#/migracao"><i class="fa-solid fa-sailboat"></i> Começar a viagem</a>
          <a class="btn" href="#/missoes"><i class="fa-solid fa-flag"></i> Ver as Buscas</a>
        </div>
      </div>
      <div class="hero-sea" aria-hidden="true">
        <div class="hero-ship">${art.ship}</div>
        <svg class="hero-waves" viewBox="0 0 400 60" preserveAspectRatio="none"><path d="M0 30 Q25 15 50 30 T100 30 T150 30 T200 30 T250 30 T300 30 T350 30 T400 30 V60 H0Z" fill="rgba(15,76,117,.55)"/><path d="M0 40 Q25 28 50 40 T100 40 T150 40 T200 40 T250 40 T300 40 T350 40 T400 40 V60 H0Z" fill="rgba(10,42,67,.8)"/></svg>
      </div>
    </section>

    <section class="log-grid">
      <div class="log-entry"><i class="fa-solid fa-database"></i><div class="stat"><span class="stat-value">${k.tabelasMigradas} → ${k.totalColecoes}</span><span class="stat-label">tabelas SQL viraram coleções</span></div></div>
      <div class="log-entry"><i class="fa-solid fa-file-lines"></i><div class="stat"><span class="stat-value">${k.totalDocumentos}</span><span class="stat-label">documentos a bordo</span></div></div>
      <div class="log-entry"><i class="fa-solid fa-users"></i><div class="stat"><span class="stat-value">${k.totalPessoas}</span><span class="stat-label">personagens · ${k.totalAkuma} Akuma no Mi</span></div></div>
      <div class="log-entry"><i class="fa-solid fa-sack-dollar"></i><div class="stat"><span class="stat-value">${compactBerries(k.maxBandoBounty)}</span><span class="stat-label">bando mais caro: ${esc(k.maxBandoNome)}</span></div></div>
    </section>

    <h2 class="section-title"><i class="fa-solid fa-skull-crossbones"></i> Capitães mais procurados</h2>
    <section class="panel" id="captain-panel">${captains.length ? captainCard(captains[0]) : '<p class="empty">Sem capitães.</p>'}</section>

    <h2 class="section-title"><i class="fa-solid fa-compass"></i> Escolha seu destino</h2>
    <section class="grid grid-4">
      ${DESTINOS.map((d) => `<a class="destino" href="${d.href}"><i class="fa-solid ${d.icon}"></i><strong>${d.title}</strong><span>${d.text}</span></a>`).join('')}
    </section>

    <h2 class="section-title"><i class="fa-solid fa-chart-pie"></i> Relatórios do navegador</h2>
    <section class="grid grid-3">
      <div class="panel"><div class="panel-title"><i class="fa-solid fa-apple-whole"></i> Akuma no Mi por tipo</div><div class="chart-box"><canvas id="ch-akuma"></canvas></div></div>
      <div class="panel"><div class="panel-title"><i class="fa-solid fa-flag"></i> Personagens por facção</div><div class="chart-box"><canvas id="ch-faccao"></canvas></div></div>
      <div class="panel"><div class="panel-title"><i class="fa-solid fa-water"></i> Mar de origem</div><div class="chart-box"><canvas id="ch-mar"></canvas></div></div>
    </section>`;

  const fruitColors = { Paramecia: '#8e44ad', Logia: '#2a8fbd', Zoan: '#3f8f3a' };
  makeChart($('#ch-akuma'), {
    type: 'doughnut',
    data: { labels: s.akumaDist.map((r) => r.tipo), datasets: [{ data: s.akumaDist.map((r) => r.qtd), backgroundColor: s.akumaDist.map((r, i) => fruitColors[r.tipo] || PALETTE[i]), borderWidth: 2 }] },
    options: { plugins: { legend: { position: 'bottom' } } },
  });
  makeChart($('#ch-faccao'), {
    type: 'pie',
    data: { labels: s.factionDist.map((r) => r.faccao), datasets: [{ data: s.factionDist.map((r) => r.qtd), backgroundColor: PALETTE, borderWidth: 2 }] },
    options: { plugins: { legend: { position: 'bottom' } } },
  });
  makeChart($('#ch-mar'), {
    type: 'bar',
    data: { labels: s.seaDist.map((r) => r.mar || '?'), datasets: [{ data: s.seaDist.map((r) => r.qtd), backgroundColor: '#0f4c75', borderRadius: 6 }] },
    options: { indexAxis: 'y', plugins: { legend: { display: false } } },
  });

  const panel = $('#captain-panel');
  panel.addEventListener('click', async (e) => {
    const nav = e.target.closest('[data-cap]');
    if (nav) {
      idx = (idx + Number(nav.dataset.cap) + captains.length) % captains.length;
      panel.innerHTML = captainCard(captains[idx]);
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) return openCharacter(Number(open.dataset.open));
    if (e.target.closest('[data-download]')) {
      if (!window.html2canvas) return newsCoo('html2canvas indisponível.', true);
      const canvas = await html2canvas($('#captain-poster'), { backgroundColor: null, scale: 2, useCORS: true });
      const a = document.createElement('a');
      a.download = `wanted_${captains[idx].nome.toLowerCase().replace(/\W+/g, '_')}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      newsCoo(`Cartaz de ${captains[idx].nome} impresso!`);
    }
  });
}
