// Cliente da API FastAPI + MongoDB. Todas as chamadas passam por aqui.

async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok || data.success === false) {
    const msg = data.detail || data.error || `HTTP ${res.status}`;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return data;
}

const cache = new Map();
async function cached(path) {
  if (!cache.has(path)) cache.set(path, request(path).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path);
}

export const api = {
  invalidate: () => cache.clear(),
  health: () => request('/health'),
  stats: () => cached('/stats'),
  schema: () => cached('/schema'),
  missions: () => cached('/missions'),
  missionRun: (id) => request(`/missions/${id}/run`),
  missionStages: (id) => request(`/missions/${id}/stages`),
  missionExplain: (id) => request(`/missions/${id}/explain`),
  characters: () => cached('/encyclopedia/characters'),
  character: (id) => request(`/encyclopedia/characters/${id}`),
  createCharacter: (body) => request('/encyclopedia/characters', { method: 'POST', body: JSON.stringify(body) }),
  deleteCharacter: (id) => request(`/encyclopedia/characters/${id}`, { method: 'DELETE' }),
  fruits: () => cached('/encyclopedia/fruits'),
  createFruit: (body) => request('/encyclopedia/fruits', { method: 'POST', body: JSON.stringify(body) }),
  world: () => cached('/encyclopedia/world'),
  compare: (a, b) => request(`/encyclopedia/compare?id1=${a}&id2=${b}`),
  query: (body) => request('/query', { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ success: false, error: e.message })),
  game: {
    characters: () => cached('/onepiecedle/characters'),
    daily: () => request('/onepiecedle/daily'),
    random: () => request('/onepiecedle/random'),
    fruit: () => request('/onepiecedle/fruit-challenge'),
    guess: (body) => request('/onepiecedle/guess', { method: 'POST', body: JSON.stringify(body) }),
    hints: (id) => request(`/onepiecedle/hint/${id}`),
  },
};
