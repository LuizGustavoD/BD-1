// Gráficos Chart.js com paleta de "tinta de mapa" que respeita o tema.
import { cssVar } from './utils.js';

export const PALETTE = ['#b3261e', '#0f4c75', '#d99a1e', '#2f7d4f', '#8e44ad', '#2a8fbd', '#6b4423', '#c2571a', '#5b6c8a', '#9c6b98'];
const live = new Set();

export function destroyCharts() {
  live.forEach((c) => c.destroy());
  live.clear();
}

export function makeChart(canvas, config) {
  if (!window.Chart || !canvas) return null;
  const text = cssVar('--text') || '#2b1d12';
  const grid = 'rgba(128,100,60,0.18)';
  Chart.defaults.font.family = 'Outfit, system-ui, sans-serif';
  Chart.defaults.color = text;
  const opts = config.options || {};
  if (config.type === 'bar' || config.type === 'line') {
    opts.scales = opts.scales || {};
    ['x', 'y'].forEach((ax) => {
      opts.scales[ax] = { grid: { color: grid }, ticks: { color: text }, ...(opts.scales[ax] || {}) };
    });
  }
  opts.responsive = true;
  opts.maintainAspectRatio = false;
  opts.plugins = { legend: { labels: { color: text } }, ...(opts.plugins || {}) };
  const chart = new Chart(canvas, { ...config, options: opts });
  live.add(chart);
  return chart;
}
