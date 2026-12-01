// Formulários de inserção (insertOne) em `personagens` e `akuma_no_mi`.
import { api } from '../api.js';
import { openModal, closeModal, newsCoo, newspaper, wantedPoster } from '../ui.js';
import { esc, berries } from '../utils.js';
import { refreshCurrent } from '../main.js';

const split = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

export function openRecruit(tab = 'char') {
  const body = openModal('Registrar na Grand Line', `
    <div class="tabs-inline">
      <button class="chip ${tab === 'char' ? 'active' : ''}" data-rtab="char"><i class="fa-solid fa-user-plus"></i> Recrutar personagem</button>
      <button class="chip ${tab === 'fruit' ? 'active' : ''}" data-rtab="fruit"><i class="fa-solid fa-apple-whole"></i> Catalogar Akuma no Mi</button>
    </div>
    <form class="recruit-form ${tab === 'char' ? '' : 'hidden'}" data-rform="char">
      <p class="muted">Gera um documento completo em <code>personagens</code> com subdocumento polimórfico (<code>detalhes_tipo</code>) e arrays embutidos.</p>
      <div class="form-grid">
        <label class="field">Nome*<input class="input" name="nome" required></label>
        <label class="field">Alcunha<input class="input" name="alcunha"></label>
        <label class="field">Tipo
          <select class="select" name="tipo_pessoa"><option>Pirata</option><option>Marinheiro</option><option value="Revolucionario">Revolucionário</option><option>Civil</option></select></label>
        <label class="field">Recompensa (฿)<input class="input" name="recompensa" type="number" min="0" value="0"></label>
        <label class="field">Patente (Marinha)<input class="input" name="patente" placeholder="Capitão, Vice-Almirante..."></label>
        <label class="field">Gênero<select class="select" name="genero"><option>Masculino</option><option>Feminino</option></select></label>
        <label class="field">Status<select class="select" name="status"><option>Vivo</option><option>Morto</option><option>Desconhecido</option></select></label>
        <label class="field">Espécie<input class="input" name="especie_nome" value="Humano"></label>
        <label class="field">Terra natal<input class="input" name="terra_natal" value="Vila Fuchsia"></label>
        <label class="field">Mar<select class="select" name="mar"><option>East Blue</option><option>West Blue</option><option>North Blue</option><option>South Blue</option><option>Grand Line</option><option>Novo Mundo</option></select></label>
        <label class="field">Afiliação<input class="input" name="afiliacao_principal" value="Pirata Independente"></label>
        <label class="field">Cargo<input class="input" name="cargo_nome" placeholder="Capitao"></label>
        <label class="field">Akuma no Mi<input class="input" name="fruta_nome" placeholder="Gomu Gomu no Mi"></label>
        <label class="field">Tipo da fruta<select class="select" name="fruta_tipo"><option>Paramecia</option><option>Logia</option><option>Zoan</option></select></label>
        <label class="field span-2">Títulos (separados por vírgula)<input class="input" name="titulos"></label>
        <label class="field span-2">Sistemas de combate<input class="input" name="sistemas_combate" placeholder="Haki do Armamento, Haki da Observação"></label>
        <label class="field span-2">Armas<input class="input" name="armas"></label>
      </div>
      <button class="btn btn-primary" type="submit"><i class="fa-solid fa-skull-crossbones"></i> insertOne em personagens</button>
    </form>
    <form class="recruit-form ${tab === 'fruit' ? '' : 'hidden'}" data-rform="fruit">
      <p class="muted">Insere um documento no catálogo mestre <code>akuma_no_mi</code>.</p>
      <div class="form-grid">
        <label class="field">Nome*<input class="input" name="nome" required></label>
        <label class="field">Tipo<select class="select" name="tipo"><option>Paramecia</option><option>Logia</option><option>Zoan</option></select></label>
        <label class="field span-2">Poder*<input class="input" name="poder" required></label>
        <label class="field span-2">Limitações<input class="input" name="limitacoes" value="Perda da capacidade de nadar e fraqueza a Kairoseki"></label>
      </div>
      <button class="btn btn-primary" type="submit"><i class="fa-solid fa-apple-whole"></i> insertOne em akuma_no_mi</button>
    </form>`, { icon: 'fa-skull-crossbones' });

  body.querySelectorAll('[data-rtab]').forEach((b) => b.addEventListener('click', () => {
    body.querySelectorAll('[data-rtab]').forEach((x) => x.classList.toggle('active', x === b));
    body.querySelectorAll('[data-rform]').forEach((f) => f.classList.toggle('hidden', f.dataset.rform !== b.dataset.rtab));
  }));

  body.querySelector('[data-rform="char"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const payload = {
      ...f,
      recompensa: Number(f.recompensa || 0),
      patente: f.patente || null,
      cargo_nome: f.cargo_nome || null,
      fruta_nome: f.fruta_nome || null,
      fruta_tipo: f.fruta_nome ? f.fruta_tipo : null,
      titulos: split(f.titulos),
      sistemas_combate: split(f.sistemas_combate),
      armas: split(f.armas),
    };
    try {
      const r = await api.createCharacter(payload);
      closeModal();
      const c = r.character;
      const pirate = c.tipo_pessoa === 'Pirata' && c.recompensa > 0;
      newspaper({
        headline: pirate ? `NOVA RECOMPENSA: ${berries(c.recompensa)}!` : `${c.nome.toUpperCase()} ENTRA PARA A HISTÓRIA`,
        sub: pirate ? `A Marinha emite cartaz de procurado para ${c.nome}` : `Novo registro de ${c.tipo_pessoa} na Grand Line`,
        poster: wantedPoster(c, { compact: true }),
        body: `<p>Um novo documento foi gravado na coleção <code>personagens</code> com <code>insertOne</code>.</p>
          <p><strong>_id:</strong> ${esc(c._id)} · <strong>tipo:</strong> ${esc(c.tipo_pessoa)} (subdocumento <code>detalhes_tipo.${esc(Object.keys(c.detalhes_tipo || {})[0] || '')}</code>)</p>
          <p>${(c.akuma_no_mi || []).length ? `Usuário da <strong>${esc(c.akuma_no_mi[0].nome)}</strong>. ` : ''}${(c.titulos || []).length} título(s), ${(c.armas || []).length} arma(s) e ${(c.sistemas_combate || []).length} sistema(s) de combate embutidos.</p>`,
        stamp: 'insertOne',
      });
      refreshCurrent();
    } catch (err) {
      newsCoo(err.message, true);
    }
  });

  body.querySelector('[data-rform="fruit"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api.createFruit(Object.fromEntries(new FormData(e.target)));
      closeModal();
      const f = r.fruit;
      newspaper({
        headline: `NOVA AKUMA NO MI DESCOBERTA!`,
        sub: `${f.nome} (${f.tipo}) é catalogada pela Marinha`,
        poster: `<div class="fruit-card fruit-${esc(f.tipo.toLowerCase())}" style="display:grid;place-items:center;padding:1rem"><div class="fruit-orb"><span></span></div></div>`,
        body: `<p><strong>Poder:</strong> ${esc(f.poder)}</p><p><strong>Limitações:</strong> ${esc(f.limitacoes)}</p><p>Documento <code>_id: ${esc(f._id)}</code> inserido em <code>akuma_no_mi</code>.</p>`,
        stamp: 'insertOne',
      });
      refreshCurrent();
    } catch (err) {
      newsCoo(err.message, true);
    }
  });
}
