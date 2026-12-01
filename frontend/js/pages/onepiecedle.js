// Laugh Tale: Onepiecedle. Adivinhe o personagem; cada palpite vira um cartaz que
// revela, atributo por atributo, o quanto você chegou perto.
import { api } from '../api.js';
import { esc, compactBerries, fruitClass, storage, setStorage, hasRealPhoto, $, $$ } from '../utils.js';
import { art, newsCoo, sfx } from '../ui.js';
import { berryRain } from '../fx.js';

const COLS = [
  ['gender', 'Gênero'], ['species', 'Espécie'], ['affiliation', 'Afiliação'],
  ['fruit_type', 'Fruta'], ['sea', 'Mar'], ['bounty', 'Recompensa'],
];

const game = { mode: 'daily', targetId: null, tries: 0, hints: [], revealed: 0, solved: false, rows: [] };

export async function render(view) {
  const chars = await api.game.characters();
  const streak = Number(storage('op_streak', 0));
  view.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-kicker">Laugh Tale · o tesouro final</div>
        <h1 class="page-title">ONEPIECEDLE</h1>
        <p class="page-lead">Descubra o personagem secreto. Cada palpite é comparado com o alvo direto nos documentos do MongoDB; o personagem aleatório vem de um <code>$sample</code>.</p>
      </div>
      <div class="game-stats">
        <div class="stat"><span class="stat-value" id="g-tries">0</span><span class="stat-label">tentativas</span></div>
        <div class="stat"><span class="stat-value" id="g-streak">${streak}🔥</span><span class="stat-label">sequência</span></div>
      </div>
    </div>
    <section class="panel game-panel">
      <div class="btn-group game-modes">
        <button class="chip" data-mode="daily"><i class="fa-solid fa-calendar-day"></i> Desafio do dia</button>
        <button class="chip" data-mode="random"><i class="fa-solid fa-dice"></i> Treino ($sample)</button>
        <button class="chip" data-mode="fruit"><i class="fa-solid fa-apple-whole"></i> Quem comeu a fruta?</button>
      </div>
      <div id="fruit-clue"></div>
      <div class="guess-box">
        <div class="autocomplete">
          <input class="input" id="g-input" placeholder="Digite o nome de um personagem..." autocomplete="off" aria-label="Palpite">
          <ul class="ac-list hidden" id="g-ac"></ul>
        </div>
        <button class="btn btn-primary" id="g-go"><i class="fa-solid fa-crosshairs"></i> Palpitar</button>
        <button class="btn" id="g-hint"><i class="fa-solid fa-lightbulb"></i> Dica <span id="g-hc">0/3</span></button>
      </div>
      <div id="g-hints" class="hints"></div>
      <div id="g-victory"></div>
      <div class="guess-grid">
        <div class="guess-head"><span>Personagem</span>${COLS.map(([, l]) => `<span>${l}</span>`).join('')}</div>
        <div id="g-rows"></div>
      </div>
      <p class="legend"><span class="cell correct">certo</span><span class="cell partial">parcial</span><span class="cell wrong">errado</span> · ⬆⬇ indica se a recompensa do alvo é maior ou menor.</p>
    </section>`;

  const input = $('#g-input');
  const ac = $('#g-ac');
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { ac.classList.add('hidden'); return; }
    const used = new Set(game.rows);
    // Busca tolerante a erros de digitação (Fuse.js), com fallback para "contém"
    const pool = chars.filter((c) => !used.has(c.id_pessoa));
    const matches = (window.Fuse
      ? new window.Fuse(pool, { keys: [{ name: 'nome', weight: 2 }, 'alcunha'], threshold: 0.4, ignoreLocation: true }).search(q, { limit: 8 }).map((r) => r.item)
      : pool.filter((c) => c.nome.toLowerCase().includes(q) || (c.alcunha || '').toLowerCase().includes(q)).slice(0, 8));
    ac.innerHTML = matches.map((c) => `<li data-id="${c.id_pessoa}" tabindex="0">${hasRealPhoto(c) ? `<img src="${esc(c.foto_url)}" alt="">` : '<span class="ac-sil"><i class="fa-solid fa-user"></i></span>'}<span><strong>${esc(c.nome)}</strong><small>${esc(c.alcunha || c.afiliacao)}</small></span></li>`).join('') || '<li class="muted">Ninguém com esse nome nos mares...</li>';
    ac.classList.remove('hidden');
  });
  ac.addEventListener('click', (e) => {
    const li = e.target.closest('[data-id]');
    if (li) guess(Number(li.dataset.id));
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = ac.querySelector('[data-id]');
      if (first && !ac.classList.contains('hidden')) guess(Number(first.dataset.id));
      else guess(null);
    }
  });
  $('#g-go').addEventListener('click', () => guess(null));
  $('#g-hint').addEventListener('click', hint);
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => start(b.dataset.mode)));
  await start(game.mode);
}

async function start(mode) {
  Object.assign(game, { mode, targetId: null, tries: 0, hints: [], revealed: 0, solved: false, rows: [] });
  $$('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  $('#g-rows').innerHTML = '';
  $('#g-hints').innerHTML = '';
  $('#g-victory').innerHTML = '';
  $('#fruit-clue').innerHTML = '';
  $('#g-tries').textContent = '0';
  $('#g-hc').textContent = '0/3';
  const data = await (mode === 'daily' ? api.game.daily() : mode === 'fruit' ? api.game.fruit() : api.game.random());
  game.targetId = data.target_id;
  if (mode === 'fruit' && data.clue) {
    $('#fruit-clue').innerHTML = `<div class="fruit-clue fruit-${esc(data.clue.fruta_tipo.toLowerCase())}">
      <div class="fruit-orb" aria-hidden="true"><span></span></div>
      <div><span class="badge ${fruitClass(data.clue.fruta_tipo)}">${esc(data.clue.fruta_tipo)}</span>
      <h3>${esc(data.clue.fruta_nome)}</h3><p>${esc(data.clue.fruta_poder)}</p><small>Quem comeu esta Akuma no Mi?</small></div></div>`;
  }
  $('#g-input').focus();
}

async function guess(id) {
  if (game.solved || !game.targetId) return;
  const input = $('#g-input');
  const name = input.value.trim();
  if (!id && !name) return;
  let data;
  try {
    data = await api.game.guess({ target_id: game.targetId, guess_id: id, guess_name: id ? null : name });
  } catch (err) {
    newsCoo(err.message, true);
    return;
  }
  input.value = '';
  $('#g-ac').classList.add('hidden');
  game.tries += 1;
  game.rows.push(data.guess.id_pessoa);
  $('#g-tries').textContent = game.tries;
  const c = data.comparison;
  const g = data.guess;
  const arrow = c.bounty.direction === 'higher' ? ' ⬆' : c.bounty.direction === 'lower' ? ' ⬇' : '';
  const photo = hasRealPhoto(g) ? `<img src="${esc(g.foto_url)}" alt="">` : art.silhouette;
  const row = document.createElement('div');
  row.className = 'guess-row';
  row.innerHTML = `<div class="cell name ${c.name.status}">${photo}<span>${esc(c.name.value)}</span></div>
    ${COLS.map(([k], i) => `<div class="cell flip ${c[k].status}" style="animation-delay:${(i + 1) * 0.18}s">${k === 'bounty' ? compactBerries(c[k].value) + arrow : esc(c[k].value)}</div>`).join('')}`;
  $('#g-rows').prepend(row);

  if (data.is_correct) {
    game.solved = true;
    const streak = Number(storage('op_streak', 0)) + 1;
    setStorage('op_streak', String(streak));
    $('#g-streak').textContent = `${streak}🔥`;
    const t = data.target_revealed;
    setTimeout(() => {
      sfx('DON!!');
      berryRain('big');
      $('#g-victory').innerHTML = `<div class="victory">
        <div class="victory-photo">${hasRealPhoto(t) ? `<img src="${esc(t.foto_url)}" alt="">` : art.silhouette}</div>
        <div><div class="page-kicker">Tesouro encontrado!</div><h3>${esc(t.nome)}</h3>
        <p>“${esc(t.alcunha || t.afiliacao)}” · ${compactBerries(t.recompensa)} · Fruta: ${esc(t.fruta)}</p>
        <p class="muted">Você acertou em ${game.tries} tentativa(s).</p>
        <div class="btn-group"><button class="btn btn-primary" id="g-again"><i class="fa-solid fa-rotate"></i> Jogar de novo</button><button class="btn" id="g-share"><i class="fa-solid fa-share-nodes"></i> Compartilhar</button></div></div>
      </div>`;
      $('#g-again').addEventListener('click', () => start(game.mode === 'daily' ? 'random' : game.mode));
      $('#g-share').addEventListener('click', share);
    }, COLS.length * 180 + 400);
  }
}

async function hint() {
  if (!game.targetId || game.revealed >= 3) return;
  if (!game.hints.length) game.hints = (await api.game.hints(game.targetId)).hints || [];
  const h = game.hints[game.revealed];
  if (!h) return;
  game.revealed += 1;
  $('#g-hc').textContent = `${game.revealed}/3`;
  $('#g-hints').insertAdjacentHTML('beforeend', `<div class="hint"><strong>${esc(h.title)}</strong> ${esc(h.text)}</div>`);
}

function share() {
  const emoji = { correct: '🟩', partial: '🟨', wrong: '🟥' };
  const lines = $$('#g-rows .guess-row').reverse().map((r) => $$('.cell.flip', r).map((c) => emoji[['correct', 'partial', 'wrong'].find((s) => c.classList.contains(s))]).join(''));
  const txt = `ONEPIECEDLE ☠ (${game.mode}) — ${game.tries} tentativa(s)\n${lines.join('\n')}\nGrand Line Database`;
  navigator.clipboard?.writeText(txt).then(() => newsCoo('Resultado copiado! Cole onde quiser.'));
}
