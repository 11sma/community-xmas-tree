#!/usr/bin/env node
'use strict';

/**
 * Renders assets/tree.svg from every file in ornaments/ and refreshes the
 * contributor list between the ORNAMENTS markers in README.md.
 *
 * Usage: node scripts/generate-tree.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { loadOrnaments } = require('./validate');

const ROOT = process.env.TREE_ROOT ? path.resolve(process.env.TREE_ROOT) : path.resolve(__dirname, '..');
const SVG_PATH = path.join(ROOT, 'assets', 'tree.svg');
const README_PATH = path.join(ROOT, 'README.md');
const MARKER_START = '<!-- ORNAMENTS_START -->';
const MARKER_END = '<!-- ORNAMENTS_END -->';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ≈ 2.39996 rad
const LIGHT_COLORS = ['#ffd166', '#ff6b6b', '#4cc9f0', '#80ed99', '#f72585'];
const EMOJI_FONT = "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Backslash-escapes every ASCII punctuation character so user text renders literally in Markdown. */
function escapeMarkdown(str = '') {
  return String(str).replace(/[!-/:-@[-`{-~]/g, '\\$&');
}

const f = (n) => Number(n.toFixed(1));

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

function computeLayout(count) {
  const scale = count > 100 ? Math.sqrt(count / 100) : 1;
  const radius = count <= 40 ? 14 : 10;
  const treeHeight = 380 * scale;
  const baseHalfWidth = 230 * scale;
  const width = Math.max(600, Math.ceil(baseHalfWidth * 2 + 80));
  const apexY = 80;
  const baseY = apexY + treeHeight;

  return {
    scale,
    radius,
    width,
    // Trunk, snowy ground and caption sit below the tree and grow with it.
    height: Math.ceil(baseY + 100 * scale),
    cx: width / 2,
    apexY,
    baseY,
    treeHeight,
    baseHalfWidth,
    tiers: Math.max(3, Math.round(3 * scale)),
    yTop: apexY + 50, // 130 at the default size
    yBottom: baseY - 20, // 440 at the default size
  };
}

const halfWidthAt = (L, y) => (L.baseHalfWidth * (y - L.apexY)) / L.treeHeight;
const usableHalfWidthAt = (L, y) => Math.max(0, halfWidthAt(L, y) * 0.8 - L.radius);

function clampToTree(L, p) {
  p.y = Math.min(L.yBottom, Math.max(L.yTop, p.y));
  const w = usableHalfWidthAt(L, p.y);
  p.x = Math.min(L.cx + w, Math.max(L.cx - w, p.x));
}

/**
 * Deterministic placement: rows are spaced so that each one covers an equal
 * slice of the triangle's area, x follows the golden angle, then a few
 * relaxation passes push overlapping ornaments apart.
 */
function placeOrnaments(count, L) {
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
    points.forEach((p) => clampToTree(L, p));
    if (!moved) break;
  }
  return points;
}

/** Small seeded PRNG so snow and lights are identical on every build. */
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

// ---------------------------------------------------------------------------
// SVG parts
// ---------------------------------------------------------------------------

function renderTiers(L) {
  const overlap = 30 * L.scale;
  const flare = 14 * L.scale;
  const parts = [];
  // Bottom tier first so each upper tier's scalloped hem overlaps the one below it.
  for (let k = L.tiers - 1; k >= 0; k--) {
    const yt = k === 0 ? L.apexY - 6 : L.apexY + (k / L.tiers) * L.treeHeight - overlap;
    const yb = L.apexY + ((k + 1) / L.tiers) * L.treeHeight;
    const topW = k === 0 ? 0 : halfWidthAt(L, yt) * 0.62;
    const botW = halfWidthAt(L, yb) + flare;
    parts.push(
      `<path d="M${f(L.cx - topW)} ${f(yt)} L${f(L.cx - botW)} ${f(yb)} Q${f(L.cx)} ${f(yb + 24 * L.scale)} ${f(L.cx + botW)} ${f(yb)} L${f(L.cx + topW)} ${f(yt)} Z" fill="url(#pine)" stroke="#143d2b" stroke-width="2"/>`,
    );
  }
  return parts.join('\n    ');
}

function renderGarlands(L) {
  const parts = [];
  let lightIndex = 0;
  for (let g = 0; g < L.tiers; g++) {
    const span = L.yBottom - L.yTop;
    const y1 = L.yTop + ((g + 0.55) / (L.tiers + 0.2)) * span;
    const y2 = y1 + 36 * L.scale;
    const x1 = L.cx - halfWidthAt(L, y1) * 0.72;
    const x2 = L.cx + halfWidthAt(L, y2) * 0.72;
    const qx = L.cx;
    const qy = Math.max(y1, y2) + 34 * L.scale;
    parts.push(
      `<path d="M${f(x1)} ${f(y1)} Q${f(qx)} ${f(qy)} ${f(x2)} ${f(y2)}" fill="none" stroke="#ffe8a3" stroke-opacity=".35" stroke-width="1.5"/>`,
    );
    const steps = Math.max(5, Math.round((x2 - x1) / 26));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * qx + t ** 2 * x2;
      const y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * qy + t ** 2 * y2;
      const color = LIGHT_COLORS[lightIndex % LIGHT_COLORS.length];
      const delay = -((lightIndex * 0.43) % 2.4).toFixed(2);
      parts.push(
        `<circle class="light" cx="${f(x)}" cy="${f(y)}" r="3.4" fill="${color}" filter="url(#glow)" style="animation-delay:${delay}s"/>`,
      );
      lightIndex++;
    }
  }
  return parts.join('\n    ');
}

function renderShape(o, x, y, r) {
  const c = o.color;
  switch (o.shape) {
    case 'star': {
      const pts = starPoints(x, y, r * 1.2, r * 0.52);
      return [
        `<polygon points="${pts}" fill="${c}" stroke="#fff" stroke-opacity=".35" stroke-linejoin="round"/>`,
        `<polygon points="${pts}" fill="url(#shade)"/>`,
      ];
    }
    case 'gift': {
      const w = r * 1.7;
      const h = r * 1.6;
      const top = y - r * 0.75;
      return [
        `<rect x="${f(x - w / 2)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" rx="2" fill="${c}"/>`,
        `<rect x="${f(x - w / 2)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" rx="2" fill="url(#shade)"/>`,
        `<rect x="${f(x - r * 0.15)}" y="${f(top)}" width="${f(r * 0.3)}" height="${f(h)}" fill="#fff" fill-opacity=".85"/>`,
        `<rect x="${f(x - w / 2)}" y="${f(top + h / 2 - r * 0.15)}" width="${f(w)}" height="${f(r * 0.3)}" fill="#fff" fill-opacity=".85"/>`,
        `<ellipse cx="${f(x - r * 0.32)}" cy="${f(top - 2)}" rx="${f(r * 0.32)}" ry="${f(r * 0.2)}" fill="#fff" fill-opacity=".9"/>`,
        `<ellipse cx="${f(x + r * 0.32)}" cy="${f(top - 2)}" rx="${f(r * 0.32)}" ry="${f(r * 0.2)}" fill="#fff" fill-opacity=".9"/>`,
      ];
    }
    case 'snowflake': {
      const spokes = [];
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 2;
        spokes.push(`M${f(x)} ${f(y)} L${f(x + Math.cos(a) * r * 0.92)} ${f(y + Math.sin(a) * r * 0.92)}`);
      }
      return [
        `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" fill-opacity=".9"/>`,
        `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="url(#shade)"/>`,
        `<path d="${spokes.join(' ')}" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-opacity=".9"/>`,
      ];
    }
    case 'bauble':
    default:
      return [
        `<rect x="${f(x - r * 0.3)}" y="${f(y - r - 3)}" width="${f(r * 0.6)}" height="4" rx="1" fill="#d4af37"/>`,
        `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}"/>`,
        `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="url(#shade)"/>`,
      ];
  }
}

function renderOrnament(o, p, r, i) {
  const x = p.x;
  const y = p.y;
  const label = o.message ? `@${o.username} — ${o.message}` : `@${o.username}`;
  const emojiSize = o.shape === 'bauble' ? r * 1.05 : r * 0.8;
  const swingDelay = -((i * 0.37) % 4).toFixed(2);
  const glintDelay = -((i * 0.71) % 3).toFixed(2);
  return [
    `<g class="orn" style="animation-delay:${swingDelay}s">`,
    `  <title>${escapeXml(label)}</title>`,
    `  <line x1="${f(x)}" y1="${f(y - r - 8)}" x2="${f(x)}" y2="${f(y - r)}" stroke="#e9d8a6" stroke-opacity=".7"/>`,
    ...renderShape(o, x, y, r).map((s) => `  ${s}`),
    `  <circle class="glint" cx="${f(x - r * 0.38)}" cy="${f(y - r * 0.38)}" r="${f(r * 0.22)}" fill="#fff" style="animation-delay:${glintDelay}s"/>`,
    `  <text x="${f(x)}" y="${f(y + 1)}" font-size="${f(emojiSize)}" text-anchor="middle" dominant-baseline="central" font-family="${EMOJI_FONT}">${escapeXml(o.emoji)}</text>`,
    `</g>`,
  ].join('\n    ');
}

function renderSnow(L) {
  const rand = prng(1225);
  const count = Math.round(45 * L.scale);
  const flakes = [];
  for (let i = 0; i < count; i++) {
    const x = rand() * L.width;
    const r = 1 + rand() * 2.2;
    const duration = 9 + rand() * 10;
    const delay = -rand() * duration;
    const opacity = 0.45 + rand() * 0.5;
    flakes.push(
      `<circle class="flake" cx="${f(x)}" cy="-10" r="${f(r)}" fill-opacity="${opacity.toFixed(2)}" style="animation-duration:${duration.toFixed(1)}s;animation-delay:${delay.toFixed(1)}s"/>`,
    );
  }
  return flakes.join('\n    ');
}

function renderSvg(ornaments) {
  const L = computeLayout(ornaments.length);
  const points = placeOrnaments(ornaments.length, L);
  const trunkW = 46 * L.scale;
  const count = ornaments.length;
  const caption =
    count === 0
      ? 'The tree is bare — open a PR to hang the first ornament!'
      : `${count} ornament${count === 1 ? '' : 's'} · open a PR to hang yours`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="img" aria-labelledby="tree-title">
  <title id="tree-title">Community Christmas Tree — ${count} ornament${count === 1 ? '' : 's'}</title>
  <!-- Auto-generated by scripts/generate-tree.js. Do not edit by hand. -->
  <defs>
    <radialGradient id="sky" cx="50%" cy="30%" r="80%">
      <stop offset="0" stop-color="#16315c"/>
      <stop offset="1" stop-color="#060d1f"/>
    </radialGradient>
    <linearGradient id="pine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#3a9a6b"/>
      <stop offset=".55" stop-color="#23704b"/>
      <stop offset="1" stop-color="#14472f"/>
    </linearGradient>
    <radialGradient id="shade" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#fff" stop-opacity=".5"/>
      <stop offset=".45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".35"/>
    </radialGradient>
    <clipPath id="frame"><rect width="${L.width}" height="${L.height}" rx="24"/></clipPath>
    <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="2.2" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="starglow" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="6" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <style>
    .flake { fill: #fff; animation: fall linear infinite; }
    @keyframes fall {
      0% { transform: translate(0, 0); }
      50% { transform: translate(14px, ${f(L.height / 2)}px); }
      100% { transform: translate(0, ${L.height + 20}px); }
    }
    .light { animation: blink 2.4s ease-in-out infinite; }
    @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }
    .orn { transform-box: fill-box; transform-origin: 50% 0; animation: swing 4s ease-in-out infinite; }
    @keyframes swing { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
    .glint { animation: glint 3s ease-in-out infinite; }
    @keyframes glint { 0%, 100% { opacity: .3; } 50% { opacity: .95; } }
    .star { transform-box: fill-box; transform-origin: center; animation: pulse 2.6s ease-in-out infinite; }
    @keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.12); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
  </style>

  <g clip-path="url(#frame)">
  <rect width="100%" height="100%" fill="url(#sky)"/>

  <g id="trunk">
    <rect x="${f(L.cx - trunkW / 2)}" y="${f(L.baseY - 10)}" width="${f(trunkW)}" height="${f(56 * L.scale)}" rx="4" fill="#6b4226"/>
  </g>
  <ellipse cx="${f(L.cx)}" cy="${f(L.baseY + 52 * L.scale)}" rx="${f(L.baseHalfWidth + 50)}" ry="${f(16 * L.scale)}" fill="#e9f1ff" fill-opacity=".9"/>

  <g id="tree">
    ${renderTiers(L)}
  </g>

  <g id="garlands">
    ${renderGarlands(L)}
  </g>

  <g id="ornaments">
    ${ornaments.map((o, i) => renderOrnament(o, points[i], L.radius, i)).join('\n    ')}
  </g>

  <polygon class="star" points="${starPoints(L.cx, L.apexY - 6, 26, 11)}" fill="#ffd166" stroke="#fff3c4" stroke-width="1.5" stroke-linejoin="round" filter="url(#starglow)"/>

  <g id="snow">
    ${renderSnow(L)}
  </g>

  </g>

  <text x="${f(L.cx)}" y="${L.height - 14}" text-anchor="middle" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-size="14" fill="#cfe0ff" fill-opacity=".85">${escapeXml(caption)}</text>
</svg>
`;
}

// ---------------------------------------------------------------------------
// README
// ---------------------------------------------------------------------------

function renderReadmeSection(ornaments) {
  const count = ornaments.length;
  const body = count
    ? [
        `**${count} ornament${count === 1 ? '' : 's'}** hanging on the tree so far:`,
        '',
        ...ornaments.map((o) => {
          const link = `[@${o.username}](https://github.com/${o.username})`;
          const message = o.message ? ` — ${escapeMarkdown(o.message)}` : '';
          return `- ${o.emoji} ${link}${message}`;
        }),
      ]
    : ['_The tree is still bare — be the first to hang an ornament!_'];
  return [MARKER_START, '', ...body, '', MARKER_END].join('\n');
}

function updateReadme(readme, ornaments) {
  const start = readme.indexOf(MARKER_START);
  const end = readme.indexOf(MARKER_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`README.md must contain ${MARKER_START} and ${MARKER_END} markers.`);
  }
  return readme.slice(0, start) + renderReadmeSection(ornaments) + readme.slice(end + MARKER_END.length);
}

function writeIfChanged(file, content) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}

function main() {
  const { ornaments, problems } = loadOrnaments();
  if (problems.length) {
    for (const { file, errors } of problems) errors.forEach((e) => console.error(`✖ ${file}: ${e}`));
    console.error('\nFix the problems above (run `node scripts/validate.js`) before generating the tree.');
    process.exit(1);
  }

  const svgChanged = writeIfChanged(SVG_PATH, renderSvg(ornaments));
  const readmeChanged = writeIfChanged(README_PATH, updateReadme(fs.readFileSync(README_PATH, 'utf8'), ornaments));

  console.log(`🎄 ${ornaments.length} ornament(s) rendered.`);
  console.log(`   assets/tree.svg ${svgChanged ? 'updated' : 'unchanged'}`);
  console.log(`   README.md ${readmeChanged ? 'updated' : 'unchanged'}`);
}

if (require.main === module) main();

module.exports = { escapeXml, escapeMarkdown, computeLayout, placeOrnaments, renderSvg, renderReadmeSection, updateReadme };
