// Coliseu Corrida: compara dois documentos de `personagens` lado a lado.
import { api } from '../api.js';
import { esc, berries, factionClass, hasRealPhoto, $ } from '../utils.js';
import { art, sfx, loader, seaKing } from '../ui.js';
import { openCharacter } from './biblioteca.js';

const FRUIT_POWER = { Logia: 3, Zoan: 2, Paramecia: 2 };

function metrics(c) {
  const fruit = (c.akuma_no_mi || [])[0];
  return {
    Recompensa: Number(c.recompensa || 0),
    Haki: (c.sistemas_combate || []).filter((s) => /haki/i.test(s.nome_sistema)).length,
    'Akuma no Mi': fruit ? FRUIT_POWER[fruit.tipo] || 1 : 0,
    'Técnicas de combate': (c.sistemas_combate || []).length,
    Títulos: (c.titulos || []).length,
    Armas: (c.armas || []).length,
  };
}

function fighter(c, m, other, side) {
  const photo = hasRealPhoto(c) ? `<img src="${esc(c.foto_url)}" alt="${esc(c.nome)}">` : art.silhouette;
  return `<div class="fighter ${side}">
    <button class="fighter-photo" data-open="${c.id_pessoa}" aria-label="Vivre Card de ${esc(c.nome)}">${photo}</button>
    <h3>${esc(c.nome)}</h3>
    <p class="muted">“${esc(c.alcunha || c.afiliacao_principal || '')}”</p>
    <div class="badges" style="justify-content:center"><span class="badge ${factionClass(c.tipo_pessoa)}">${esc(c.tipo_pessoa)}</span><span class="badge b-gold">${esc(c.afiliacao_principal || '')}</span></div>
    <div class="power-bars">
      ${Object.entries(m).map(([k, v]) => {
        const max = Math.max(v, other[k], 1);
        const win = v > other[k];
        return `<div class="power ${win ? 'win' : ''}"><span>${k}</span><div class="pbar"><i style="--w:${Math.max(3, (v / max) * 100)}%"></i></div><b>${k === 'Recompensa' ? berries(v) : v}</b></div>`;
      }).join('')}
    </div>
    <p class="muted small">${(c.akuma_no_mi || []).map((f) => `${esc(f.nome)} (${esc(f.tipo)})`).join(', ') || 'Sem Akuma no Mi'}</p>
  </div>`;
}

export async function render(view) {
  const { items } = await api.characters();
  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Coliseu Corrida · comparando documentos</div>
        <h1 class="page-title">Quem vence o duelo?</h1>
        <p class="page-lead">Dois documentos da coleção <code>personagens</code> frente a frente. Como cada documento já carrega frutas, Haki, armas e títulos embutidos, a comparação inteira usa só 2 leituras.</p>
      </div>
      <button class="btn btn-primary" id="duel-random"><i class="fa-solid fa-dice"></i> Duelo aleatório</button>
    </div>
    <section class="panel">
      <div class="arena-selects">
        <select class="select" id="f1" aria-label="Lutador 1">${items.map((c) => `<option value="${c.id_pessoa}">${esc(c.nome)}</option>`).join('')}</select>
        <span class="vs-mini">VS</span>
        <select class="select" id="f2" aria-label="Lutador 2">${items.map((c) => `<option value="${c.id_pessoa}">${esc(c.nome)}</option>`).join('')}</select>
      </div>
      <div id="arena-out"></div>
    </section>`;
  const f1 = $('#f1');
  const f2 = $('#f2');
  f1.value = items[0]?.id_pessoa;
  f2.value = items[1]?.id_pessoa;

  const duel = async () => {
    const out = $('#arena-out');
    out.innerHTML = loader('Os lutadores entram na arena...');
    try {
      const { fighter1: a, fighter2: b } = await api.compare(f1.value, f2.value);
      const ma = metrics(a);
      const mb = metrics(b);
      const wins = (x, y) => Object.keys(x).filter((k) => x[k] > y[k]).length;
      const wa = wins(ma, mb);
      const wb = wins(mb, ma);
      const winner = wa === wb ? (ma.Recompensa >= mb.Recompensa ? a : b) : (wa > wb ? a : b);
      out.innerHTML = `<div class="arena">
        ${fighter(a, ma, mb, winner === a ? 'winner' : '')}
        <div class="vs-burst"><span>VS</span><small>${wa} × ${wb}</small></div>
        ${fighter(b, mb, ma, winner === b ? 'winner' : '')}
      </div>
      <div class="arena-verdict"><i class="fa-solid fa-crown"></i> <strong>${esc(winner.nome)}</strong> vence em ${Math.max(wa, wb)} de 6 categorias${wa === wb ? ' (desempate pela recompensa)' : ''}!</div>`;
      sfx('DON!!');
    } catch (err) {
      out.innerHTML = seaKing(err);
    }
  };
  f1.addEventListener('change', duel);
  f2.addEventListener('change', duel);
  $('#duel-random').addEventListener('click', () => {
    const pick = () => items[Math.floor(Math.random() * items.length)].id_pessoa;
    f1.value = pick();
    do { f2.value = pick(); } while (f2.value === f1.value && items.length > 1);
    duel();
  });
  $('#arena-out').addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) openCharacter(Number(o.dataset.open));
  });
  duel();
}
