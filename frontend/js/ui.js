// Componentes de interface temáticos: News Coo, modal, loader, Rei do Mar, DON!!, arte SVG.
import { esc, hasRealPhoto, berries, ORIGINALS } from './utils.js';
import { berryRain } from './fx.js';

/* ---------- Arte SVG desenhada à mão ---------- */
export const art = {
  ship: `<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M8 30 L56 30 L48 42 L16 42 Z" fill="#6b4423" stroke="#3f2714" stroke-width="2"/><rect x="30" y="6" width="3" height="25" fill="#3f2714"/><path d="M33 8 L52 20 L33 26 Z" fill="#f3e6c8" stroke="#3f2714" stroke-width="1.5"/><path d="M30 10 L14 24 L30 26 Z" fill="#f3e6c8" stroke="#3f2714" stroke-width="1.5"/><circle cx="41" cy="18" r="3" fill="#2b1d12"/><path d="M30 6 L38 3 L30 1 Z" fill="#b3261e"/></svg>`,
  denDenMushi: `<svg viewBox="0 0 60 40" aria-hidden="true"><ellipse cx="30" cy="34" rx="26" ry="5" fill="#e9c98f" stroke="#3f2714" stroke-width="2"/><circle class="ddm-shell" cx="24" cy="22" r="13" stroke="#3f2714" stroke-width="2"/><path d="M24 22 m-7 0 a7 7 0 1 0 7 -7 a4 4 0 1 0 4 4" fill="none" stroke="#3f2714" stroke-width="1.8"/><path d="M38 32 Q44 20 46 12" stroke="#3f2714" stroke-width="2" fill="none"/><path d="M41 32 Q48 22 52 13" stroke="#3f2714" stroke-width="2" fill="none"/><ellipse class="ddm-eye" cx="46" cy="10" rx="3.2" ry="3.6" fill="#fff" stroke="#3f2714" stroke-width="1.5"/><ellipse class="ddm-eye" cx="52.5" cy="11" rx="3.2" ry="3.6" fill="#fff" stroke="#3f2714" stroke-width="1.5"/><circle cx="46.5" cy="10.5" r="1.2" fill="#2b1d12"/><circle cx="53" cy="11.5" r="1.2" fill="#2b1d12"/></svg>`,
  silhouette: `<svg class="silhouette" viewBox="0 0 100 120" aria-hidden="true"><ellipse cx="50" cy="40" rx="22" ry="25" fill="currentColor"/><path d="M10 120 Q14 72 50 70 Q86 72 90 120 Z" fill="currentColor"/><path d="M20 28 Q50 2 80 28 L86 32 Q50 22 14 32 Z" fill="currentColor" opacity="0.7"/><text x="50" y="47" font-size="22" text-anchor="middle" fill="#e9d3a1" font-family="serif">?</text></svg>`,
  seaKing: `<svg viewBox="0 0 120 70" aria-hidden="true"><path d="M0 60 Q15 52 30 60 T60 60 T90 60 T120 60 V70 H0Z" fill="#0f4c75"/><path d="M30 60 Q34 20 62 14 Q90 10 96 30 Q100 42 88 44 L70 40 Q62 50 58 60 Z" fill="#7a4fa0" stroke="#2b1d12" stroke-width="2"/><circle cx="82" cy="26" r="4" fill="#fff" stroke="#2b1d12"/><circle cx="83" cy="26" r="1.8" fill="#2b1d12"/><path d="M88 40 L92 36 L94 42 L98 37" stroke="#fff" stroke-width="2" fill="none"/><path d="M48 24 L44 14 L54 20 M58 17 L58 6 L65 15" fill="#f2c14e" stroke="#2b1d12"/></svg>`,
  jollyRoger: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="28" r="14" fill="#f3e6c8"/><circle cx="26" cy="27" r="3.5" fill="#1e1a14"/><circle cx="38" cy="27" r="3.5" fill="#1e1a14"/><rect x="27" y="36" width="10" height="7" rx="2" fill="#f3e6c8"/><path d="M14 18 Q32 4 50 18 L48 22 Q32 14 16 22 Z" fill="#f2c14e" stroke="#b3261e" stroke-width="2"/><path d="M8 48 L56 58 M56 48 L8 58" stroke="#f3e6c8" stroke-width="5" stroke-linecap="round"/></svg>`,
  seagull: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 30 Q20 14 32 30 Q44 14 58 30 Q44 24 32 38 Q20 24 6 30Z" fill="#f3f6fa" stroke="#1d5fa8" stroke-width="2"/><text x="32" y="58" text-anchor="middle" font-size="12" font-weight="800" fill="#1d5fa8" font-family="sans-serif">MARINE</text></svg>`,
};

export function logPose(usesIndex) {
  return `<div class="logpose ${usesIndex ? 'found' : 'lost'}">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <rect x="8" y="58" width="84" height="22" rx="10" fill="#6b4423" stroke="#3f2714" stroke-width="3"/>
      <circle cx="50" cy="50" r="30" fill="rgba(143,211,232,0.35)" stroke="#3f2714" stroke-width="3"/>
      <circle cx="50" cy="50" r="30" fill="url(#lpshine)"/>
      <defs><radialGradient id="lpshine" cx="0.35" cy="0.3" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <g class="needle"><path d="M50 24 L55 50 L50 52 L45 50 Z" fill="#b3261e"/><path d="M50 76 L55 50 L50 48 L45 50 Z" fill="#f3e6c8" stroke="#3f2714" stroke-width="0.8"/></g>
      <circle cx="50" cy="50" r="3" fill="#3f2714"/>
    </svg>
    <div class="logpose-text"></div>
  </div>`;
}

/* ---------- News Coo (toast) ---------- */
let ncTimer;
export function newsCoo(message, isError = false) {
  const el = document.getElementById('news-coo');
  if (!el) return;
  el.classList.toggle('error', isError);
  el.querySelector('p').textContent = message;
  el.querySelector('.nc-head strong').textContent = isError ? 'EXTRA! ALERTA NO MAR' : 'WORLD ECONOMY NEWS';
  el.querySelector('.nc-head span').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  el.classList.add('show');
  clearTimeout(ncTimer);
  ncTimer = setTimeout(() => el.classList.remove('show'), 3800);
}

/* ---------- Loader e erro ---------- */
export function loader(text = 'Navegando pela Grand Line...') {
  return `<div class="loader" role="status"><svg viewBox="0 0 90 60" aria-hidden="true"><g class="ship" transform="translate(13 2)">${art.ship.replace(/<\/?svg[^>]*>/g, '')}</g><path class="wave" d="M0 50 Q10 44 20 50 T40 50 T60 50 T80 50 T100 50 T120 50" stroke="#0f4c75" stroke-width="3" fill="none"/></svg><span>${esc(text)}</span></div>`;
}

export function seaKing(err) {
  return `<div class="sea-king">${art.seaKing}<strong>Um Rei do Mar atacou a requisição!</strong><p>${esc(err?.message || err || 'Erro desconhecido')}</p></div>`;
}

/* ---------- DON!! ---------- */
export function sfx(text = 'DON!!') {
  const el = document.createElement('div');
  el.className = 'sfx';
  el.innerHTML = `<span>${esc(text)}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

/* ---------- Modal ---------- */
export function openModal(title, html, { icon = 'fa-scroll' } = {}) {
  const modal = document.getElementById('modal');
  modal.querySelector('.modal-head h3').innerHTML = `<i class="fa-solid ${icon}"></i> ${esc(title)}`;
  const body = modal.querySelector('.modal-body');
  body.innerHTML = html;
  modal.classList.remove('hidden');
  modal.querySelector('.modal-head .btn').focus();
  return body;
}
export function closeModal() {
  document.getElementById('modal').classList.add('hidden');
}

/* ---------- Cartaz WANTED ---------- */
export function wantedPoster(c, { compact = false } = {}) {
  const isMarine = c.tipo_pessoa === 'Marinheiro';
  const photo = hasRealPhoto(c)
    ? `<img src="${esc(c.foto_url)}" alt="${esc(c.nome)}" loading="lazy">`
    : art.silhouette;
  const bounty = Number(c.recompensa || 0);
  const bountyText = bounty > 0 ? new Intl.NumberFormat('pt-BR').format(bounty) + '-' : (isMarine ? (c.detalhes_tipo?.marinheiro?.patente || 'Marinha') : 'SEM RECOMPENSA');
  return `<article class="wanted ${isMarine ? 'marine-card' : ''}" data-person="${c.id_pessoa}" tabindex="0" role="button" aria-label="Abrir Vivre Card de ${esc(c.nome)}">
    <div class="wanted-h">${isMarine ? 'MARINE' : 'WANTED'}</div>
    <div class="wanted-photo">${photo}${!hasRealPhoto(c) && ORIGINALS.has(c.nome) ? '<span class="original-stamp">ORIGINAL<br>DO GRUPO</span>' : ''}</div>
    <div class="wanted-doa">${isMarine ? 'JUSTIÇA ABSOLUTA' : 'DEAD OR ALIVE'}</div>
    <div class="wanted-name">${esc(c.nome)}</div>
    <div class="wanted-bounty">${bounty > 0 ? '<span class="berry">฿</span>' : ''}${esc(bountyText)}</div>
    ${compact ? '' : `<div class="wanted-marine">${esc(c.afiliacao_principal || '')}</div>`}
  </article>`;
}

export function bountyLabel(c) {
  return Number(c.recompensa || 0) > 0 ? berries(c.recompensa) : 'Sem recompensa';
}

/* ---------- Jornal da World Economy (cerimônia de nova recompensa / escrita no banco) ---------- */
export function newspaper({ headline, sub = '', poster = '', body = '', stamp = 'MONGODB' }) {
  const el = document.createElement('div');
  el.className = 'newspaper-overlay';
  el.innerHTML = `<article class="newspaper" role="dialog" aria-label="${esc(headline)}">
    <header><span>Nº ${Math.floor(Math.random() * 9000 + 1000)}</span><strong>WORLD ECONOMY NEWS</strong><span>${new Date().toLocaleDateString('pt-BR')}</span></header>
    <h2>${esc(headline)}</h2>
    ${sub ? `<p class="np-sub">${esc(sub)}</p>` : ''}
    <div class="np-body">${poster ? `<div class="np-poster">${poster}</div>` : ''}<div class="np-text">${body}</div></div>
    <div class="np-stamp">${esc(stamp)}</div>
    <button class="btn btn-sm" data-np-close><i class="fa-solid fa-xmark"></i> Fechar jornal</button>
  </article>`;
  document.body.appendChild(el);
  sfx('DON!!');
  berryRain('big');
  const close = () => el.remove();
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-np-close]')) close(); });
  el.querySelector('[data-np-close]').focus();
}

/* ---------- Esqueleto de carregamento (pergaminho em branco) ---------- */
export function skeleton(kind = 'cards') {
  const head = '<div class="sk sk-kicker"></div><div class="sk sk-title"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div>';
  const card = kind === 'posters'
    ? '<div class="sk-card poster"><div class="sk sk-photo"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div></div>'
    : '<div class="sk-card"><div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div></div>';
  return `<div class="skeleton" aria-busy="true" aria-label="Carregando">
    <div class="sk-head">${head}</div>
    <div class="sk-grid ${kind}">${card.repeat(kind === 'posters' ? 12 : 6)}</div>
    <p class="sk-wake hidden"><i class="fa-solid fa-mug-hot"></i> O navio está acordando: o servidor gratuito hiberna quando fica sem visitas. Isso leva até ~1 minuto só na primeira vez.</p>
  </div>`;
}
