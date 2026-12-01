'use strict';

/** Helpers shared by every tree style. */

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ≈ 2.39996 rad

const LIGHT_COLORS = ['#ffd166', '#ff6b6b', '#4cc9f0', '#80ed99', '#f72585'];

// The edition shown on the trees and the site.
const YEAR = 2026;

const EMOJI_FONT = "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const f = (n) => Number(n.toFixed(1));

/** Small seeded PRNG so every decoration is identical on every build. */
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function starPoints(cx, cy, outer, inner) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? inner : outer;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(`${f(cx + r * Math.cos(a))},${f(cy + r * Math.sin(a))}`);
  }
  return pts.join(' ');
}

/** Point on a quadratic Bézier. */
const quad = (p0, c, p1, t) => ({
  x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t ** 2 * p1.x,
  y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t ** 2 * p1.y,
});

/** Half-width of the ideal triangular silhouette at height y. */
const halfWidthAt = (L, y) => (L.baseHalfWidth * (y - L.apexY)) / L.treeHeight;

/**
 * Deterministic placement: rows are spaced so that each one covers an equal
 * slice of the triangle's area, x follows the golden angle, then a few
 * relaxation passes push overlapping ornaments apart.
 *
 * `L` needs cx, apexY, yTop, yBottom and radius; `usableHalfWidthAt(L, y)` says how far
 * from the centre an ornament may hang at height y.
 */
function placeOrnaments(count, L, usableHalfWidthAt) {
  const top2 = (L.yTop - L.apexY) ** 2;
  const bottom2 = (L.yBottom - L.apexY) ** 2;
  const points = [];

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const y = L.apexY + Math.sqrt(top2 + t * (bottom2 - top2));
    const x = L.cx + Math.sin(i * GOLDEN_ANGLE) * usableHalfWidthAt(L, y);
    points.push({ x, y });
  }

  const minDist = 2 * L.radius + 4;
  for (let iter = 0; iter < 120; iter++) {
    let moved = false;
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = points[i];
        const b = points[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 1e-6) {
          dx = j % 2 ? 1 : -1;
          dy = 0.3;
          d = Math.hypot(dx, dy);
        }
        const push = (minDist - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved = true;
      }
    }
    for (const p of points) {
      p.y = Math.min(L.yBottom, Math.max(L.yTop, p.y));
      const w = usableHalfWidthAt(L, p.y);
      p.x = Math.min(L.cx + w, Math.max(L.cx - w, p.x));
    }
    if (!moved) break;
  }
  return points;
}

/** Mixes a #rrggbb colour with another; t=0 keeps `a`, t=1 gives `b`. */
function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Data attributes that let the GitHub Pages site find and describe each ornament. */
function ornamentData(o) {
  return `data-user="${escapeXml(o.username)}" data-emoji="${escapeXml(o.emoji)}" data-message="${escapeXml(o.message)}"`;
}

module.exports = { YEAR, ornamentData, GOLDEN_ANGLE, LIGHT_COLORS, EMOJI_FONT, escapeXml, f, prng, starPoints, quad, halfWidthAt, placeOrnaments, mix };
