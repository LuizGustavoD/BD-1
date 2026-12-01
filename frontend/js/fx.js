// Efeitos de comemoração com canvas-confetti: chuva de berries (฿) e moedas de ouro.
// Se a biblioteca não carregar (CDN fora do ar) ou o usuário preferir menos movimento, nada acontece.

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let shapes = null;

function berryShapes() {
  if (shapes || !window.confetti?.shapeFromText) return shapes;
  shapes = [
    window.confetti.shapeFromText({ text: '฿', scalar: 2.2, color: '#d99a1e' }),
    window.confetti.shapeFromText({ text: '🪙', scalar: 2.2 }),
    window.confetti.shapeFromText({ text: '💰', scalar: 2.2 }),
  ];
  return shapes;
}

/** Chuva de berries. `power`: 'small' | 'big' */
export function berryRain(power = 'big') {
  if (!window.confetti || reduced()) return;
  const s = berryShapes();
  const base = {
    shapes: s || ['circle'],
    colors: ['#f2c14e', '#d99a1e', '#b3261e', '#fff4d6'],
    scalar: 2,
    gravity: 0.9,
    ticks: 220,
    disableForReducedMotion: true,
    zIndex: 90,
  };
  if (power === 'small') {
    window.confetti({ ...base, particleCount: 26, spread: 70, origin: { y: 0.65 } });
    return;
  }
  const end = Date.now() + 600;
  (function frame() {
    window.confetti({ ...base, particleCount: 2, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    window.confetti({ ...base, particleCount: 2, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  }());
  window.confetti({ ...base, particleCount: 28, spread: 100, startVelocity: 38, origin: { y: 0.35 } });
}
