// Poneglyph: visualizador de documentos MongoDB.
// Mostra o JSON real com destaque para os padrões de modelagem NoSQL:
//   verde  = Embedding (subdocumento/array embutido)
//   azul   = Extended Reference (projeção de outra coleção)
//   roxo   = Polymorphic Pattern (subdocumento especializado por subtipo)
import { esc } from './utils.js';

const REF_KEYS = new Set(['especie', 'origem', 'tripulacao_vinculada', 'usuarios', 'localizacao', 'localizacoes', 'akuma_no_mi']);
const POLY_KEYS = new Set(['detalhes_tipo']);
const GLYPHS = 'ΔΞΨΩЖЯΣΦΛΠБДЙЮΓθλψ§¤ΘЄЉЊЋЏ';

function tagFor(key, value) {
  if (POLY_KEYS.has(key)) return '<span class="tag-poly">Polymorphic</span>';
  if (REF_KEYS.has(key)) return '<span class="tag-ref">Extended Ref.</span>';
  const isEmbed = (Array.isArray(value) && value.some((v) => v && typeof v === 'object')) || (value && typeof value === 'object' && !Array.isArray(value));
  return isEmbed ? '<span class="tag-embed">Embedded</span>' : '';
}

function primitive(v) {
  if (v === null || v === undefined) return '<span class="jnull">null</span>';
  if (typeof v === 'number') return `<span class="jn">${v}</span>`;
  if (typeof v === 'boolean') return `<span class="jb">${v}</span>`;
  return `<span class="js">"${esc(v)}"</span>`;
}

function node(key, value, depth) {
  const k = key !== null ? `<span class="jk">"${esc(key)}"</span>: ` : '';
  if (value === null || typeof value !== 'object') return `<div class="row">${k}${primitive(value)},</div>`;
  const isArr = Array.isArray(value);
  const entries = isArr ? value.map((v, i) => [null, v, i]) : Object.entries(value).map(([kk, vv]) => [kk, vv]);
  const open = isArr ? '[' : '{';
  const close = isArr ? ']' : '}';
  if (!entries.length) return `<div class="row">${k}${open}${close},</div>`;
  const tag = key !== null ? tagFor(key, value) : '';
  const count = isArr ? ` <span class="jnull">${value.length} item(s)</span>` : '';
  const inner = entries.map(([kk, vv]) => node(kk, vv, depth + 1)).join('');
  return `<details ${depth < 2 ? 'open' : ''}><summary>${k}${open}${count}${tag}</summary>${inner}<div>${close},</div></details>`;
}

export function renderJsonTree(doc) {
  return `<div class="json-tree">${node(null, doc, 0)}</div>`;
}

function glyphText(n = 160) {
  let s = '';
  for (let i = 0; i < n; i += 1) s += GLYPHS[Math.floor(Math.random() * GLYPHS.length)] + (i % 18 === 17 ? '\n' : '');
  return s;
}

/** Retorna o HTML de um Poneglyph. Se `sealed`, começa coberto com glifos até ser decifrado. */
export function poneglyph(doc, { sealed = true, collection = '' } = {}) {
  return `<div class="poneglyph ${sealed ? '' : 'deciphered'}">
    <div class="poneglyph-cover">
      <div class="glyphs">${esc(glyphText())}</div>
      <button class="btn btn-gold" data-decipher><i class="fa-solid fa-book-open-reader"></i> Decifrar documento${collection ? ` de <code>${esc(collection)}</code>` : ''}</button>
    </div>
    <div class="json-legend">
      <span><i class="dot dot-embed"></i> Embedded (dados embutidos)</span>
      <span><i class="dot dot-ref"></i> Extended Reference (cópia leve de outra coleção)</span>
      <span><i class="dot dot-poly"></i> Polymorphic (subtipo)</span>
      <button class="btn btn-sm btn-ghost" data-copy-json style="margin-left:auto;color:inherit;border-color:rgba(255,255,255,.3)"><i class="fa-regular fa-copy"></i> Copiar JSON</button>
    </div>
    ${renderJsonTree(doc)}
    <script type="application/json" class="pg-raw">${esc(JSON.stringify(doc))}</script>
  </div>`;
}

/** Liga os botões "Decifrar" e "Copiar" dentro de um container (delegação). */
export function bindPoneglyphs(root, onCopy) {
  root.addEventListener('click', (e) => {
    const dec = e.target.closest('[data-decipher]');
    if (dec) {
      const pg = dec.closest('.poneglyph');
      const glyphs = pg.querySelector('.glyphs');
      let ticks = 0;
      const t = setInterval(() => {
        glyphs.textContent = glyphText();
        ticks += 1;
        if (ticks > 6) { clearInterval(t); pg.classList.add('deciphered'); }
      }, 70);
      return;
    }
    const cp = e.target.closest('[data-copy-json]');
    if (cp) {
      const raw = cp.closest('.poneglyph').querySelector('.pg-raw')?.textContent || '{}';
      const txt = new DOMParser().parseFromString(raw, 'text/html').documentElement.textContent;
      navigator.clipboard?.writeText(JSON.stringify(JSON.parse(txt), null, 2)).then(() => onCopy?.());
    }
  });
}
