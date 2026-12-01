// ============================================================================
// GRAND LINE VOYAGE — SPA (ES Modules, sem build)
// Roteamento por hash: #/porto, #/biblioteca/personagens, #/migracao,
// #/missoes/busca3, #/console, #/arena, #/onepiecedle
// ============================================================================
import { api } from './api.js';
import { $, $$, esc, storage, setStorage } from './utils.js';
import { art, closeModal, newsCoo, seaKing, loader } from './ui.js';
import { bindPoneglyphs } from './poneglyph.js';
import * as porto from './pages/porto.js';
import * as biblioteca from './pages/biblioteca.js';
import * as migracao from './pages/migracao.js';
import * as missoes from './pages/missoes.js';
import * as mapa from './pages/mapa.js';
import * as consolePage from './pages/console.js';
import * as arena from './pages/arena.js';
import * as onepiecedle from './pages/onepiecedle.js';
import { openRecruit } from './pages/recruit.js';

export const ISLANDS = [
  { route: 'porto', name: 'Porto de Partida', concept: 'Visão geral', icon: 'fa-anchor', page: porto },
  { route: 'migracao', name: 'Carta Náutica', concept: '32 tabelas → 9 coleções', icon: 'fa-map', page: migracao },
  { route: 'biblioteca', name: 'Biblioteca de Ohara', concept: 'Coleções & documentos', icon: 'fa-book', page: biblioteca },
  { route: 'mapa', name: 'Mapa do Mundo', concept: 'Ilhas & origens', icon: 'fa-earth-americas', page: mapa },
  { route: 'missoes', name: 'Marineford', concept: 'Buscas 1, 2 e 3', icon: 'fa-flag', page: missoes },
  { route: 'console', name: 'Den Den Mushi', concept: 'Console MQL / CRUD', icon: 'fa-terminal', page: consolePage },
  { route: 'arena', name: 'Coliseu Corrida', concept: 'Comparar documentos', icon: 'fa-hand-fist', page: arena },
  { route: 'onepiecedle', name: 'Laugh Tale', concept: 'Onepiecedle', icon: 'fa-crown', page: onepiecedle },
];

function renderNav() {
  const track = $('#route-track');
  track.innerHTML = ISLANDS.map((i) => `
    <a class="island" href="#/${i.route}" data-route="${i.route}">
      <span class="island-blob"><i class="fa-solid ${i.icon}"></i></span>
      <span class="island-name">${esc(i.name)}</span>
      <span class="island-concept">${esc(i.concept)}</span>
    </a>`).join('') + `<div class="route-ship" id="route-ship">${art.ship}</div>`;
}

function moveShip(route) {
  const island = $(`.island[data-route="${route}"]`);
  const ship = $('#route-ship');
  $$('.island').forEach((el) => el.classList.toggle('active', el === island));
  if (!island || !ship) return;
  ship.style.left = `${island.offsetLeft + island.offsetWidth / 2}px`;
  island.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

let currentRoute = null;
async function router() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'porto').split('/').map(decodeURIComponent);
  const [route, ...params] = parts;
  const island = ISLANDS.find((i) => i.route === route) || ISLANDS[0];
  moveShip(island.route);
  const view = $('#view');
  if (currentRoute !== parts.join('/')) {
    currentRoute = parts.join('/');
    view.innerHTML = loader();
    view.classList.remove('view'); void view.offsetWidth; view.classList.add('view');
    document.title = `${island.name} · Grand Line Database`;
    try {
      await island.page.render(view, params);
    } catch (err) {
      console.error(err);
      view.innerHTML = seaKing(err);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

async function renderConnection() {
  const el = $('#dendenmushi');
  try {
    const h = await api.health();
    const c = h.database || {};
    const mode = c.mode === 'cloud' ? 'awake' : c.mode === 'error' ? 'dead' : 'sleepy';
    el.className = `dendenmushi ${mode}`;
    const label = c.mode === 'cloud' ? 'Atlas (nuvem)' : c.mode === 'error' ? 'Sem sinal' : 'Fallback local';
    el.querySelector('.ddm-label').innerHTML = `${esc(label)}<small>${esc(c.endpoint || c.database || '')}</small>`;
    el.title = c.mode === 'cloud'
      ? `Den Den Mushi acordado: conectado ao MongoDB Atlas (${c.endpoint}).`
      : c.mode === 'error'
        ? `Den Den Mushi sem sinal: ${c.fallback_reason || 'nenhuma instância MongoDB acessível'}`
        : `Den Den Mushi sonolento: usando ${c.label} (${c.endpoint}). ${c.fallback_reason ? 'Motivo: ' + c.fallback_reason : 'MONGODB_URI não configurada.'}`;
  } catch (err) {
    el.className = 'dendenmushi dead';
    el.querySelector('.ddm-label').innerHTML = 'Sem sinal<small>API indisponível</small>';
    el.title = err.message;
  }
}

function setupTheme() {
  const saved = storage('glv-theme');
  if (saved) document.documentElement.dataset.theme = saved;
  const btn = $('#btn-theme');
  const sync = () => {
    const dark = document.documentElement.dataset.theme === 'dark'
      || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    btn.innerHTML = dark ? '<i class="fa-solid fa-scroll"></i><span class="sr-only">Tema pergaminho</span>' : '<i class="fa-solid fa-moon"></i><span class="sr-only">Tema mar noturno</span>';
    btn.title = dark ? 'Tema Pergaminho' : 'Tema Mar Noturno';
    return dark;
  };
  sync();
  btn.addEventListener('click', () => {
    const dark = sync();
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    setStorage('glv-theme', document.documentElement.dataset.theme);
    sync();
    window.dispatchEvent(new CustomEvent('themechange'));
  });
}

function setupGlobal() {
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal' || e.target.closest('[data-close-modal]')) closeModal();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  // Foto ausente ou quebrada: troca por silhueta em vez de mostrar ícone de imagem quebrada
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.fallback || !img.closest('.wanted-photo, .vivre-photo, .fighter-photo, .victory-photo, .cell.name, .ac-list')) return;
    img.dataset.fallback = '1';
    img.outerHTML = art.silhouette;
  }, true);
  bindPoneglyphs(document.body, () => newsCoo('Documento copiado para a área de transferência!'));
  $('#btn-recruit').addEventListener('click', () => openRecruit());
  window.addEventListener('resize', () => moveShip(currentRoute?.split('/')[0] || 'porto'));
}

document.addEventListener('DOMContentLoaded', () => {
  renderNav();
  setupTheme();
  setupGlobal();
  renderConnection();
  window.addEventListener('hashchange', router);
  router();
});

/** Força re-render da rota atual (após escritas no banco). */
export function refreshCurrent() {
  api.invalidate();
  currentRoute = null;
  router();
}
