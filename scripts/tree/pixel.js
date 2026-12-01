'use strict';

/**
 * The GitHub-style tree (assets/tree-pixel.svg): branches made of contribution-graph
 * cells with live "commit" activity, pixel-art ornaments, ASCII snow and sparkles,
 * and a terminal caption. The garlands are the same ones the classic tree uses.
 */

const { EMOJI_FONT, LIGHT_COLORS, escapeXml, f, prng, mix, placeOrnaments: place, ornamentData, YEAR } = require('./common');
const { renderGarlands, lightDefs, GARLAND_CSS } = require('./garlands');

const PITCH = 13; // cell + gap, like the contribution graph
const CELL = 10;
const GH = {
  bg: '#0d1117',
  border: '#30363d',
  text: '#e6edf3',
  muted: '#8b949e',
  link: '#58a6ff',
  success: '#3fb950',
  levels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
};
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

// ---------------------------------------------------------------------------
// Pixel-art sprites (9×9). c colour · h highlight · d shade · o outline ·
// k gold cap · r white ribbon · . transparent
// ---------------------------------------------------------------------------

const SPRITES = {
  bauble: [
    '...kkk...',
    '....k....',
    '..ooooo..',
    '.ohhccco.',
    'ohcccccdo',
    'occcccddo',
    'occccdddo',
    '.ocddddo.',
    '..ooooo..',
  ],
  star: [
    '....c....',
    '...hcc...',
    '...ccc...',
    'chhcccccd',
    '.ccccccd.',
    '..cccdd..',
    '..ccddd..',
    '.cdd.ddd.',
    '.d.....d.',
  ],
  gift: [
    '..rr.rr..',
    '...rrr...',
    'hhhhrcccc',
    'hcccrcccd',
    'rrrrrrrrr',
    'hcccrcccd',
    'ccccrcccd',
    'ccccrccdd',
    'ddddrdddd',
  ],
  snowflake: [
    '....c....',
    '.c..c..c.',
    '..c.c.c..',
    '...hch...',
    'cccchcccc',
    '...hch...',
    '..c.c.c..',
    '.c..c..c.',
    '....c....',
  ],
};

const TOP_STAR = [
  '.....h.....',
  '.....c.....',
  '....hcc....',
  '....ccc....',
  'chhhhcccccd',
  '.cccccccdd.',
  '..cccccdd..',
  '...ccccd...',
  '..cccdddd..',
  '..ccd..dd..',
  '.cd.....dd.',
];

/** Renders a sprite as one crisp path per colour, merging horizontal runs. */
function renderSprite(rows, x0, y0, p, palette) {
  const byColor = new Map();
  rows.forEach((row, ry) => {
    let rx = 0;
    while (rx < row.length) {
      const ch = row[rx];
      let len = 1;
      while (rx + len < row.length && row[rx + len] === ch) len++;
      if (ch !== '.' && palette[ch]) {
        const d = `M${f(x0 + rx * p)} ${f(y0 + ry * p)}h${f(len * p)}v${f(p)}h${f(-len * p)}z`;
        byColor.set(palette[ch], (byColor.get(palette[ch]) || '') + d);
      }
      rx += len;
    }
  });
  return [...byColor].map(([color, d]) => `<path d="${d}" fill="${color}"/>`).join('');
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function computeLayout(count) {
  const scale = count > 100 ? Math.sqrt(count / 100) : 1;
  const radius = count <= 40 ? 16 : 12;
  const rows = Math.round((480 * scale) / PITCH);
  const treeHeight = rows * PITCH;
  const baseHalfWidth = 290 * scale;
  const width = Math.max(800, Math.ceil(baseHalfWidth * 2 + 120));
  const cx = width / 2;
  const apexY = 130;
  const baseY = apexY + treeHeight;
  const tiers = Math.max(5, Math.round(5 * scale));
  const envelope = (y) => (baseHalfWidth * (y - apexY)) / treeHeight;

  // Half-width of every row, in cells. Each tier starts narrower than the one above
  // ends, which gives the stepped pixel silhouette.
  const rowHalf = [];
  const rowTierPos = [];
  for (let i = 0; i < rows; i++) {
    const k = Math.floor((i * tiers) / rows);
    const start = Math.ceil((k * rows) / tiers);
    const end = Math.ceil(((k + 1) * rows) / tiers) - 1;
    const u = end > start ? (i - start) / (end - start) : 1;
    const topHalf = k === 0 ? 0 : envelope(apexY + start * PITCH) * 0.5;
    const botHalf = envelope(apexY + (end + 1) * PITCH) + 12 * scale;
    rowHalf.push(Math.round((topHalf + u * (botHalf - topHalf)) / PITCH));
    rowTierPos.push(u);
  }

  const trunkRows = 3;
  const groundTop = baseY + (trunkRows - 1) * PITCH;
  const groundRows = 3;

  return {
    scale,
    radius,
    width,
    height: groundTop + groundRows * PITCH + 96,
    cx,
    apexY,
    baseY,
    treeHeight,
    baseHalfWidth,
    rows,
    rowHalf,
    rowTierPos,
    trunkRows,
    trunkHalf: Math.max(1, Math.round(scale)),
    groundTop,
    groundRows,
    yTop: apexY + 60,
    yBottom: baseY - PITCH - radius * 0.5,
  };
}

const cellX = (L, j) => L.cx - CELL / 2 + j * PITCH;
const rowY = (L, i) => L.apexY + i * PITCH;

/** Half-width covered by cells at height y (the row's extent). */
function coverageAt(L, y) {
  const i = Math.floor((y - L.apexY) / PITCH);
  if (i < 0 || i >= L.rows) return 0;
  return L.rowHalf[i] * PITCH + CELL / 2;
}

/** An ornament's whole sprite must sit on cells, so check its top, middle and bottom rows. */
const usableHalfWidthAt = (L, y) =>
  Math.max(0, Math.min(coverageAt(L, y - L.radius), coverageAt(L, y), coverageAt(L, y + L.radius)) - L.radius - 4);

const placeOrnaments = (count, L) => place(count, L, usableHalfWidthAt);

// ---------------------------------------------------------------------------
// SVG parts
// ---------------------------------------------------------------------------

/** Contribution-graph cells: lit from the left, darker under each tier, some "committing". */
function renderCells(L) {
  const rand = prng(2026);
  const out = [];
  for (let i = 0; i < L.rows; i++) {
    const h = L.rowHalf[i];
    const u = L.rowTierPos[i];
    for (let j = -h; j <= h; j++) {
      const side = h ? j / h : 0;
      const score = 2.25 - side * 1.15 + u * 0.75 + (rand() - 0.5) * 1.6 - (Math.abs(j) === h ? 0.7 : 0);
      const level = Math.max(1, Math.min(4, Math.round(score)));
      const roll = rand();
      let cls = `l${level}`;
      if (roll < 0.045) cls = `l${level} px`; // a pixel light cycling through colours
      else if (roll < 0.17) cls += level >= 3 ? ` fade${1 + Math.floor(rand() * 3)}` : ` commit${1 + Math.floor(rand() * 3)}`;
      const delay = cls.includes(' ') ? ` style="animation-delay:${(-rand() * 6).toFixed(2)}s"` : '';
      out.push(`<use href="#cell" x="${f(cellX(L, j))}" y="${f(rowY(L, i))}" class="${cls}"${delay}/>`);
    }
  }
  return out.join('');
}

/** One solid rectangle per row: the silhouette used to clip garlands and the shine. */
function renderRowClip(L) {
  const rects = [];
  for (let i = 0; i < L.rows; i++) {
    const h = L.rowHalf[i];
    rects.push(`<rect x="${f(cellX(L, -h))}" y="${f(rowY(L, i))}" width="${f(2 * h * PITCH + CELL)}" height="${PITCH}"/>`);
  }
  return rects.join('');
}

function renderTrunkAndGround(L) {
  const rand = prng(99);
  const out = [];
  const bark = ['#4a3018', '#6e4b2a', '#8b5e34'];
  for (let i = 0; i < L.trunkRows; i++) {
    for (let j = -L.trunkHalf; j <= L.trunkHalf; j++) {
      const shade = j < 0 ? 2 : j === 0 ? 1 : 0;
      out.push(`<use href="#cell" x="${f(cellX(L, j))}" y="${f(L.baseY + i * PITCH)}" fill="${bark[shade]}"/>`);
    }
  }
  const snow = ['#f0f6fc', '#c9d1d9', '#8b949e'];
  const groundHalf = Math.round((L.baseHalfWidth + 70) / PITCH);
  for (let i = 0; i < L.groundRows; i++) {
    for (let j = -groundHalf; j <= groundHalf; j++) {
      const edge = Math.abs(j) / groundHalf;
      if (i === 0 && (rand() < 0.35 + edge * 0.5 || Math.abs(j) <= L.trunkHalf)) continue; // bumpy top, trunk shows
      if (i === 1 && rand() < edge * 0.4) continue;
      const tone = Math.min(2, Math.max(0, Math.round(edge * 1.4 + rand() * 0.8 + i * 0.3 - 0.4)));
      out.push(`<use href="#cell" x="${f(cellX(L, j))}" y="${f(L.groundTop + i * PITCH)}" fill="${snow[tone]}"/>`);
    }
  }
  return out.join('');
}

function renderOrnament(o, pt, r, i) {
  const p = (2 * r) / 9;
  const x0 = Math.round(pt.x - 4.5 * p);
  const y0 = Math.round(pt.y - 4.5 * p);
  const palette = {
    c: o.color,
    h: mix(o.color, '#ffffff', 0.55),
    d: mix(o.color, '#000000', 0.35),
    o: mix(o.color, '#000000', 0.55),
    k: '#e3b341',
    r: '#f0f6fc',
  };
  const label = o.message ? `@${o.username} — ${o.message}` : `@${o.username}`;
  const emojiY = o.shape === 'bauble' ? y0 + 5.3 * p : y0 + 4.6 * p;
  const delay = -((i * 0.29) % 1.8).toFixed(2);
  return [
    `<g class="orn" ${ornamentData(o)} style="animation-delay:${delay}s">`,
    `<title>${escapeXml(label)}</title>`,
    `<path d="M${f(x0 + 4.5 * p)} ${f(y0 - 7)}v7" stroke="${GH.muted}"/>`,
    renderSprite(SPRITES[o.shape] || SPRITES.bauble, x0, y0, p, palette),
    `<text x="${f(x0 + 4.5 * p)}" y="${f(emojiY)}" font-size="${f(r * 0.8)}" text-anchor="middle" dominant-baseline="central" font-family="${EMOJI_FONT}">${escapeXml(o.emoji)}</text>`,
    `</g>`,
  ].join('');
}

function renderTopStar(L) {
  const p = 4;
  const size = TOP_STAR.length * p;
  const x0 = Math.round(L.cx - size / 2);
  const y0 = L.apexY - size + 6;
  const sprite = renderSprite(TOP_STAR, x0, y0, p, { c: '#e3b341', h: '#f8e3a1', d: '#9e6a03' });
  const cy = y0 + size / 2;
  const sparkles = [
    ['+', -42, -16, 16],
    ['*', 40, -22, 14],
    ['·', -30, 22, 18],
    ['+', 34, 18, 12],
    ['✦', -54, 6, 12],
    ['✦', 56, -2, 10],
  ]
    .map(
      ([ch, dx, dy, size], k) =>
        `<text class="blink" x="${f(L.cx + dx)}" y="${f(cy + dy)}" font-size="${size}" style="animation-delay:${(-k * 0.37).toFixed(2)}s">${ch}</text>`,
    )
    .join('');
  return `<g class="twinkle">${sprite}</g><g fill="#f8e3a1" font-family="${MONO}" text-anchor="middle" dominant-baseline="central">${sparkles}</g>`;
}

function renderSkyPixels(L) {
  const rand = prng(7);
  const out = [];
  for (let i = 0; i < 34; i++) {
    const x = Math.round(rand() * (L.width - 40)) + 20;
    const y = Math.round(60 + rand() * (L.baseY - 160));
    if (Math.abs(x - L.cx) < (y - L.apexY + 60) * (L.baseHalfWidth / L.treeHeight) + 40) continue; // keep off the tree
    const size = rand() < 0.3 ? 3 : 2;
    out.push(
      `<rect class="blink" x="${x}" y="${y}" width="${size}" height="${size}" fill="#c9d1d9" style="animation-delay:${(-rand() * 3).toFixed(2)}s;animation-duration:${(1.4 + rand() * 2).toFixed(1)}s"/>`,
    );
  }
  return out.join('');
}

/** Falling ASCII snow. */
function renderSnow(L) {
  const rand = prng(1225);
  const chars = ['*', '+', '.', '·', '°', '*'];
  const out = [];
  for (let i = 0; i < Math.round(48 * L.scale); i++) {
    const x = rand() * L.width;
    const size = 9 + rand() * 9;
    const duration = 9 + rand() * 10;
    out.push(
      `<text class="flake" x="${f(x)}" y="-10" font-size="${f(size)}" fill-opacity="${(0.4 + rand() * 0.5).toFixed(2)}" style="animation-duration:${duration.toFixed(1)}s;animation-delay:${(-rand() * duration).toFixed(1)}s">${chars[i % chars.length]}</text>`,
    );
  }
  return out.join('');
}

function renderChrome(L, count) {
  const legendX = L.width - 36 - (5 * PITCH + 72);
  const footY = L.height - 52;
  const legend = GH.levels
    .map((c, i) => `<use href="#cell" x="${legendX + 34 + i * PITCH}" y="${L.height - 34}" fill="${c}"/>`)
    .join('');
  const summary =
    count === 0
      ? 'the tree is bare · open a PR to hang the first ornament'
      : `${count} ornament${count === 1 ? '' : 's'} hung · open a PR to hang yours`;
  return `<g font-family="${MONO}" font-size="14">
    <text x="24" y="38"><tspan fill="${GH.link}" font-weight="600">community-xmas-tree</tspan><tspan fill="${GH.muted}"> / assets / </tspan><tspan fill="${GH.text}" font-weight="600">tree-pixel.svg</tspan></text>
    <text x="24" y="${footY}" fill="${GH.muted}">$ <tspan fill="${GH.text}">git push origin main</tspan></text>
    <text x="24" y="${footY + 22}" fill="${GH.text}"><tspan fill="${GH.success}">✔</tspan> ${escapeXml(summary)} <tspan class="cursor" fill="${GH.text}">█</tspan></text>
    <rect x="${L.width - 160}" y="19" width="136" height="26" rx="13" fill="#161b22" stroke="${GH.border}"/>
    <text x="${L.width - 92}" y="37" text-anchor="middle" font-size="13" fill="${GH.muted}">Christmas <tspan fill="${GH.success}" font-weight="600">${YEAR}</tspan></text>
    <text x="${legendX}" y="${L.height - 25}" fill="${GH.muted}" font-size="11">Less</text>
    ${legend}
    <text x="${legendX + 34 + 5 * PITCH + 4}" y="${L.height - 25}" fill="${GH.muted}" font-size="11">More</text>
  </g>`;
}

function renderSvg(ornaments) {
  const L = computeLayout(ornaments.length);
  const points = placeOrnaments(ornaments.length, L);
  const count = ornaments.length;
  const garlands = renderGarlands(L);
  const [l0, l1, l2, l3, l4] = GH.levels;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="img" aria-labelledby="pixel-title">
  <title id="pixel-title">Community Christmas Tree ${YEAR}, GitHub style — ${count} ornament${count === 1 ? '' : 's'}</title>
  <!-- Auto-generated by scripts/generate-tree.js. Do not edit by hand. -->
  <defs>
    <rect id="cell" width="${CELL}" height="${CELL}" rx="2"/>
    <clipPath id="frame"><rect width="${L.width}" height="${L.height}" rx="12"/></clipPath>
    <clipPath id="treeClip">${renderRowClip(L)}</clipPath>
    <linearGradient id="shineBand" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".16"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    ${lightDefs()}
  </defs>
  <style>
    .l0 { fill: ${l0}; } .l1 { fill: ${l1}; } .l2 { fill: ${l2}; } .l3 { fill: ${l3}; } .l4 { fill: ${l4}; }
    .commit1 { animation: commit 3.1s ease-in-out infinite; }
    .commit2 { animation: commit 4.3s ease-in-out infinite; }
    .commit3 { animation: commit 5.7s ease-in-out infinite; }
    @keyframes commit { 45%, 55% { fill: ${l4}; } }
    .fade1 { animation: fade 3.7s ease-in-out infinite; }
    .fade2 { animation: fade 4.9s ease-in-out infinite; }
    .fade3 { animation: fade 6.1s ease-in-out infinite; }
    @keyframes fade { 45%, 55% { fill: ${l1}; } }
    .px { animation: px 2.8s steps(1) infinite; }
    @keyframes px { 0% { fill: ${LIGHT_COLORS[0]}; } 25% { fill: ${LIGHT_COLORS[1]}; } 50% { fill: ${LIGHT_COLORS[2]}; } 75% { fill: ${LIGHT_COLORS[4]}; } }
    .shine { animation: shine 7s ease-in-out infinite; }
    @keyframes shine { 0% { transform: translateX(-${L.width}px); } 55%, 100% { transform: translateX(${L.width}px); } }
    .orn { animation: bob 1.8s steps(1) infinite; }
    @keyframes bob { 50% { transform: translateY(-2px); } }
    .blink { animation: blink 1.6s steps(1) infinite; }
    @keyframes blink { 50% { opacity: .15; } }
    .twinkle { animation: twinkle 2.4s steps(1) infinite; }
    @keyframes twinkle { 50% { opacity: .75; } }
    .cursor { animation: cursor 1s steps(1) infinite; }
    @keyframes cursor { 50% { opacity: 0; } }
    .flake { fill: #c9d1d9; animation: fall linear infinite; }
    @keyframes fall {
      0% { transform: translate(0, 0); }
      50% { transform: translate(12px, ${f(L.height / 2)}px); }
      100% { transform: translate(0, ${L.height + 20}px); }
    }
    ${GARLAND_CSS}
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
  </style>

  <g clip-path="url(#frame)">
  <rect width="100%" height="100%" fill="${GH.bg}"/>
  <g id="sky">${renderSkyPixels(L)}</g>
  <g id="ground" shape-rendering="crispEdges">${renderTrunkAndGround(L)}</g>
  <g id="cells">${renderCells(L)}</g>
  <g clip-path="url(#treeClip)">
    <rect class="shine" x="0" y="${L.apexY}" width="${f(L.width * 0.35)}" height="${f(L.treeHeight)}" fill="url(#shineBand)"/>
  </g>
  <g id="garlands" clip-path="url(#treeClip)">
      ${garlands.draped}
  </g>
  <g id="bulbs">
      ${garlands.bulbs}
  </g>
  <g id="ornaments" shape-rendering="crispEdges">
    ${ornaments.map((o, i) => renderOrnament(o, points[i], L.radius, i)).join('\n    ')}
  </g>
  ${renderTopStar(L)}
  <g id="snow" font-family="${MONO}">${renderSnow(L)}</g>
  ${renderChrome(L, count)}
  </g>
  <rect x=".5" y=".5" width="${L.width - 1}" height="${L.height - 1}" rx="12" fill="none" stroke="${GH.border}"/>
</svg>
`;
}

module.exports = { computeLayout, placeOrnaments, renderSvg, coverageAt, SPRITES };
