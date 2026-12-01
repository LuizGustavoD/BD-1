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
          <button class="btn btn-sea" data-start-tour><i class="fa-solid fa-compass"></i> Tour guiado (2 min)</button>
          <a class="btn" href="#/missoes"><i class="fa-solid fa-flag"></i> Ver as Buscas</a>
        </div>
      </div>
      <div class="hero-sea" aria-hidden="true">
        <svg class="hero-scene" viewBox="0 0 600 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b6ea5"/><stop offset=".55" stop-color="#f19a5e"/><stop offset="1" stop-color="#f7d58b"/></linearGradient>
            <linearGradient id="skyNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050f1c"/><stop offset=".7" stop-color="#16345a"/><stop offset="1" stop-color="#2d5378"/></linearGradient>
            <linearGradient id="seaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d6a97"/><stop offset="1" stop-color="#0a2a43"/></linearGradient>
            <radialGradient id="sunGlow"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#ffd36b" stop-opacity=".9"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
          </defs>
          <rect class="sky" width="600" height="180"/>
          <g class="stars">${Array.from({ length: 28 }, (_, i) => `<circle cx="${(i * 97) % 600}" cy="${(i * 53) % 140 + 6}" r="${i % 3 ? 0.9 : 1.5}" style="animation-delay:${(i % 7) * 0.4}s"/>`).join('')}</g>
          <g class="sun"><circle cx="430" cy="150" r="70" fill="url(#sunGlow)"/><circle cx="430" cy="150" r="30" fill="#ffe08a"/></g>
          <g class="moon"><circle cx="440" cy="60" r="20" fill="#f3e6c8"/><circle cx="450" cy="54" r="18" class="moon-cut"/></g>
          <g class="cloud c1"><ellipse cx="80" cy="50" rx="34" ry="11"/><ellipse cx="102" cy="42" rx="22" ry="13"/><ellipse cx="62" cy="45" rx="18" ry="9"/></g>
          <g class="cloud c2"><ellipse cx="300" cy="80" rx="42" ry="10"/><ellipse cx="326" cy="72" rx="24" ry="12"/></g>
          <g class="gulls"><path d="M0 0 q6 -6 12 0 q6 -6 12 0"/><path d="M30 14 q5 -5 10 0 q5 -5 10 0"/></g>
          <g class="far-island"><path d="M470 182 Q520 150 590 182 Z" fill="#2c4a3a"/><path d="M528 160 q-4 -26 -2 -38" stroke="#2c4a3a" stroke-width="3" fill="none"/><path d="M526 122 q-16 -2 -24 8 M526 122 q14 -6 24 4 M526 122 q-6 -12 -18 -14 M526 122 q8 -12 20 -10" stroke="#2c4a3a" stroke-width="3" fill="none" stroke-linecap="round"/></g>
          <rect y="180" width="600" height="100" fill="url(#seaGrad)"/>
          <g class="glints"><rect x="395" y="192" width="70" height="2.5" rx="1"/><rect x="410" y="204" width="44" height="2" rx="1"/><rect x="420" y="216" width="26" height="2" rx="1"/></g>
          <g class="hero-boat">
            <path d="M185 212 L330 212 L312 244 L205 244 Z" fill="#7a4a24" stroke="#2b1d12" stroke-width="3"/>
            <path d="M190 220 L326 220" stroke="#2b1d12" stroke-width="2"/>
            <circle cx="225" cy="230" r="3.5" fill="#2b1d12"/><circle cx="252" cy="230" r="3.5" fill="#2b1d12"/><circle cx="279" cy="230" r="3.5" fill="#2b1d12"/>
            <path d="M322 212 Q342 196 336 182" stroke="#2b1d12" stroke-width="3" fill="none"/>
            <rect x="255" y="96" width="5" height="118" fill="#3f2714"/>
            <path d="M260 106 Q312 132 260 194 Z" fill="#f3e6c8" stroke="#2b1d12" stroke-width="2.5"/>
            <path d="M255 112 Q200 140 255 196 Z" fill="#efe0bd" stroke="#2b1d12" stroke-width="2.5"/>
            <g transform="translate(274 150)"><circle r="10" fill="#2b1d12"/><circle cx="-3.5" cy="-1" r="2.2" fill="#f3e6c8"/><circle cx="3.5" cy="-1" r="2.2" fill="#f3e6c8"/><path d="M-12 8 L12 14 M12 8 L-12 14" stroke="#2b1d12" stroke-width="2.5"/></g>
            <g class="flag"><path d="M260 98 L292 102 L288 112 L292 122 L260 118 Z" fill="#1e1a14"/><circle cx="273" cy="108" r="4" fill="#f3e6c8"/><path d="M267 116 l12 -2" stroke="#f3e6c8" stroke-width="1.6"/></g>
          </g>
          <path class="wave w1" d="M0 236 Q25 228 50 236 T100 236 T150 236 T200 236 T250 236 T300 236 T350 236 T400 236 T450 236 T500 236 T550 236 T600 236 T650 236 T700 236 T750 236 T800 236 T850 236 T900 236 T950 236 T1000 236 T1050 236 T1100 236 T1150 236 T1200 236 V280 H0Z" fill="rgba(29,106,151,.75)"/>
          <path class="wave w2" d="M0 252 Q30 243 60 252 T120 252 T180 252 T240 252 T300 252 T360 252 T420 252 T480 252 T540 252 T600 252 T660 252 T720 252 T780 252 T840 252 T900 252 T960 252 T1020 252 T1080 252 T1140 252 T1200 252 V280 H0Z" fill="rgba(10,42,67,.92)"/>
        </svg>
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
