// Tour guiado (driver.js): apresenta, em ~2 minutos, cada ponto avaliado do trabalho:
// migração correta, aplicação funcionando no banco novo, coleções e buscas.
import { newsCoo } from './ui.js';
import { setStorage } from './utils.js';

const STEPS = [
  { route: 'porto', element: '.brand', title: 'Bem-vindo à Grand Line Database ☠', description: 'O banco de One Piece do BD I (PostgreSQL, 32 tabelas) foi migrado para o <b>MongoDB</b>. Este tour mostra em 2 minutos cada parte pedida no trabalho.' },
  { route: 'porto', element: '#dendenmushi', title: 'Den Den Mushi: a conexão', description: 'Verde = conectado ao <b>MongoDB Atlas</b> na nuvem. Laranja = fallback automático para o Mongo local. A aplicação inteira roda sobre o banco novo.' },
  { route: 'porto', element: '.route-nav', title: 'A rota da viagem', description: 'Cada ilha demonstra uma parte da migração. Atalhos: teclas <kbd>1</kbd>–<kbd>8</kbd> e <kbd>Ctrl</kbd>+<kbd>K</kbd> para buscar qualquer coisa.' },
  { route: 'migracao', element: '#btn-sail', title: '32 tabelas → 9 coleções', description: 'Na Carta Náutica, <b>Zarpar!</b> anima cada tabela do PostgreSQL embarcando na coleção que a absorveu. A view de 11 JOINs "afunda".' },
  { route: 'migracao', element: '.fleet', title: 'Estrutura de cada coleção', description: 'Clique em um navio: padrão de modelagem (Polymorphic, Embedding, Extended Reference), índices, regra <code>$jsonSchema</code> e <b>1 documento representativo</b>.' },
  { route: 'biblioteca/personagens', element: '.shelf', title: 'Biblioteca de Ohara', description: 'Cada livro é uma coleção com dados reais do MongoDB. Qualquer cartão pode ser <b>decifrado</b> para ver o JSON.' },
  { route: 'biblioteca/personagens', element: '.poster-wall .wanted', title: 'SQL × Documento', description: 'Abra um cartaz: a aba <b>SQL × Documento</b> mostra as 13 tabelas do T1 lado a lado com o único documento do T2.' },
  { route: 'missoes/busca3', element: '.grid.grid-2', title: 'Buscas do T1 em MongoDB', description: 'As Buscas 1, 2 e 3: SQL original × pipeline MQL, com a tradução cláusula a cláusula logo abaixo.' },
  { route: 'missoes/busca3', element: '#btn-voyage', title: 'Viagem pelo pipeline', description: 'Executa o pipeline estágio a estágio e mostra quantos documentos sobrevivem a cada <code>$match</code>, <code>$unwind</code>, <code>$group</code>...' },
  { route: 'missoes/busca3', element: '.stamp', title: 'Paridade 100%', description: 'O resultado foi comparado linha a linha com o PostgreSQL original na migração. O <b>Log Pose</b> mais abaixo mostra o índice usado (<code>explain()</code>).' },
  { route: 'console', element: '.haki-builder', title: 'Console Den Den Mushi', description: 'Monte consultas por cliques (Construtor Haki) ou escreva MQL: <code>find</code>, <code>aggregate</code>, <code>insertOne</code>, <code>updateOne</code>, <code>deleteOne</code>.' },
  { route: 'mapa', element: '.world-map', title: 'Mapa do Mundo', description: 'Ilhas da coleção <code>locais</code> e personagens agrupados pelo campo embutido <code>origem.mar</code>.' },
  { route: 'porto', element: '#btn-recruit', title: 'Pronto para zarpar! 🏴‍☠️', description: 'Experimente <b>Recrutar</b> um personagem (insertOne), comparar no Coliseu ou jogar o Onepiecedle. Bons mares!' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function goTo(route, selector) {
  const target = `#/${route}`;
  if (location.hash !== target) location.hash = target;
  for (let i = 0; i < 80; i += 1) {
    const el = document.querySelector(selector);
    if (el && !document.querySelector('#view .skeleton')) {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      await sleep(150);
      return true;
    }
    await sleep(100);
  }
  return false;
}

export async function startTour() {
  const lib = window.driver?.js?.driver;
  if (!lib) { newsCoo('Tour indisponível (biblioteca não carregou).', true); return; }
  document.getElementById('modal')?.classList.add('hidden');
  setStorage('glv-tour-done', '1');

  let d;
  const move = async (i) => {
    if (i < 0) return;
    if (i >= STEPS.length) { d.destroy(); return; }
    await goTo(STEPS[i].route, STEPS[i].element);
    d.moveTo(i);
  };
  d = lib({
    showProgress: true,
    progressText: '{{current}} de {{total}}',
    nextBtnText: 'Próximo ›',
    prevBtnText: '‹ Voltar',
    doneBtnText: 'Zarpar! ⚓',
    overlayColor: '#0a2a43',
    overlayOpacity: 0.62,
    stagePadding: 8,
    stageRadius: 12,
    popoverClass: 'glv-popover',
    steps: STEPS.map((s) => ({ element: s.element, popover: { title: s.title, description: s.description } })),
    onNextClick: () => move((d.getActiveIndex() ?? 0) + 1),
    onPrevClick: () => move((d.getActiveIndex() ?? 0) - 1),
  });
  await goTo(STEPS[0].route, STEPS[0].element);
  d.drive(0);
}
