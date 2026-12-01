'use strict';

/**
 * Ribbons, bead swags and bulb strings. Both tree styles use exactly these, so the
 * garlands always look the same. A layout `L` needs cx, apexY, baseY, yTop, scale,
 * treeHeight and baseHalfWidth; callers clip the result to their own silhouette.
 */

const { LIGHT_COLORS, f, quad, halfWidthAt } = require('./common');

const RIBBON_STYLES = [
  // satin red
  (d, w) => [
    `<path d="${d}" stroke="#6d0f1a" stroke-width="${f(w + 3)}"/>`,
    `<path d="${d}" stroke="#c1121f" stroke-width="${f(w)}"/>`,
    `<path d="${d}" stroke="#ff8a8a" stroke-width="${f(w * 0.25)}" stroke-opacity=".55"/>`,
  ],
  // gold lamé
  (d, w) => [
    `<path d="${d}" stroke="#7a5a0e" stroke-width="${f(w + 3)}"/>`,
    `<path d="${d}" stroke="#d4a72c" stroke-width="${f(w)}"/>`,
    `<path d="${d}" stroke="#fff1a8" stroke-width="${f(w * 0.22)}" stroke-opacity=".7"/>`,
    `<path d="${d}" stroke="#fffbe6" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0.1 13" stroke-opacity=".9"/>`,
  ],
  // candy stripe
  (d, w) => [
    `<path d="${d}" stroke="#8c0016" stroke-width="${f(w + 3)}"/>`,
    `<path d="${d}" stroke="#fdf6f0" stroke-width="${f(w)}"/>`,
    `<path d="${d}" stroke="#d00027" stroke-width="${f(w)}" stroke-dasharray="7 7"/>`,
  ],
];

/** Ribbons spiral around the tree; the silhouette clip hides the part behind it. */
function renderRibbons(L) {
  const count = Math.max(3, Math.round(3 * L.scale));
  const w = 11 * L.scale;
  const parts = [];
  for (let r = 0; r < count; r++) {
    const yL = L.yTop + 20 + ((r + 0.15) / count) * (L.baseY - L.yTop - 40);
    const yR = yL + 80 * L.scale;
    const p0 = { x: L.cx - halfWidthAt(L, yL) - 40, y: yL };
    const p1 = { x: L.cx + halfWidthAt(L, yR) + 40, y: yR };
    const c = { x: L.cx, y: (yL + yR) / 2 + 46 * L.scale };
    const d = `M${f(p0.x)} ${f(p0.y)}Q${f(c.x)} ${f(c.y)} ${f(p1.x)} ${f(p1.y)}`;
    parts.push(...RIBBON_STYLES[r % RIBBON_STYLES.length](d, w));
  }
  return parts.join('\n      ');
}

/** Swags of gold and pearl beads, draped between the ribbons. */
function renderBeads(L) {
  const count = Math.max(2, Math.round(2 * L.scale));
  const colors = [
    ['#f5d27a', '#a67c1a'],
    ['#fbf7ef', '#b9b2a6'],
  ];
  const parts = [];
  for (let g = 0; g < count; g++) {
    const yA = L.yTop + 70 + ((g + 0.6) / count) * (L.baseY - L.yTop - 120);
    const yB = yA + 40 * L.scale;
    const p0 = { x: L.cx + halfWidthAt(L, yA) * 0.95, y: yA };
    const p1 = { x: L.cx - halfWidthAt(L, yB) * 0.95, y: yB };
    const c = { x: L.cx, y: Math.max(yA, yB) + 60 * L.scale };
    const [fill, stroke] = colors[g % colors.length];
    const n = Math.round(Math.abs(p0.x - p1.x) / 6.5);
    const beads = [];
    for (let i = 0; i <= n; i++) {
      const p = quad(p0, c, p1, i / n);
      beads.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="2.3"/>`);
    }
    parts.push(`<g fill="${fill}" stroke="${stroke}" stroke-width=".6">${beads.join('')}</g>`);
  }
  return parts.join('\n      ');
}

/** Strings of coloured bulbs on a dark wire, with a chasing blink. */
function renderBulbStrings(L) {
  const strings = Math.max(3, Math.round(3 * L.scale));
  const parts = [];
  let index = 0;
  for (let g = 0; g < strings; g++) {
    const yA = L.yTop + 10 + ((g + 0.45) / strings) * (L.baseY - L.yTop - 50);
    const yB = yA + 50 * L.scale;
    const p0 = { x: L.cx - halfWidthAt(L, yA) * 0.92, y: yA };
    const p1 = { x: L.cx + halfWidthAt(L, yB) * 0.92, y: yB };
    const c = { x: L.cx, y: Math.max(yA, yB) + 40 * L.scale };
    parts.push(
      `<path d="M${f(p0.x)} ${f(p0.y)}Q${f(c.x)} ${f(c.y)} ${f(p1.x)} ${f(p1.y)}" fill="none" stroke="#0d1f16" stroke-width="1.4" stroke-opacity=".8"/>`,
    );
    const n = Math.max(6, Math.round(Math.abs(p1.x - p0.x) / 30));
    for (let i = 0; i <= n; i++) {
      const p = quad(p0, c, p1, i / n);
      const ci = index % LIGHT_COLORS.length;
      const delay = (-((i * 0.18) % 2.4)).toFixed(2);
      const tilt = ((i % 2 ? 1 : -1) * 18).toFixed(0);
      parts.push(
        `<g class="bulb" style="animation-delay:${delay}s"><circle cx="${f(p.x)}" cy="${f(p.y + 6)}" r="17" fill="url(#halo${ci})"/><g transform="rotate(${tilt} ${f(p.x)} ${f(p.y)})"><ellipse cx="${f(p.x)}" cy="${f(p.y + 6.5)}" rx="3.8" ry="5.8" fill="${LIGHT_COLORS[ci]}"/><ellipse cx="${f(p.x - 1.2)}" cy="${f(p.y + 5)}" rx="1" ry="2" fill="#fff" fill-opacity=".7"/><rect x="${f(p.x - 2)}" y="${f(p.y - 1)}" width="4" height="3" rx=".6" fill="#2b2b2b"/></g></g>`,
      );
      index++;
    }
  }
  return parts.join('\n      ');
}

/** <defs> the bulbs need: one soft halo gradient per light colour. */
function lightDefs() {
  return LIGHT_COLORS.map(
    (c, i) =>
      `<radialGradient id="halo${i}"><stop offset="0" stop-color="${c}" stop-opacity=".85"/><stop offset=".3" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
  ).join('\n    ');
}

/** CSS for the bulbs' chasing blink. */
const GARLAND_CSS = `.bulb { animation: chase 2.4s ease-in-out infinite; }
    @keyframes chase { 0%, 100% { opacity: 1; } 50% { opacity: .3; } }`;

/** Ribbons and beads (to be clipped to the tree) and bulb strings (drawn on top). */
function renderGarlands(L) {
  return {
    draped: `<g fill="none">\n      ${renderRibbons(L)}\n      </g>\n      ${renderBeads(L)}`,
    bulbs: renderBulbStrings(L),
  };
}

module.exports = { renderGarlands, lightDefs, GARLAND_CSS };
