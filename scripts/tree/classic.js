'use strict';

/** The classic, painterly tree (assets/tree.svg). */

const { EMOJI_FONT, escapeXml, f, prng, starPoints, halfWidthAt, placeOrnaments: place, YEAR } = require('./common');
const { renderGarlands, lightDefs, GARLAND_CSS } = require('./garlands');

function computeLayout(count) {
  const scale = count > 100 ? Math.sqrt(count / 100) : 1;
  const radius = count <= 40 ? 16 : 12;
  const treeHeight = 500 * scale;
  const baseHalfWidth = 290 * scale;
  const width = Math.max(800, Math.ceil(baseHalfWidth * 2 + 120));
  const apexY = 96;
  const baseY = apexY + treeHeight;
  const cx = width / 2;
  const tiers = Math.max(6, Math.round(6 * scale));

  // Each tier is a trapezoid; its top tucks under the hem of the tier above.
  const tierHeight = treeHeight / tiers;
  const envelope = (y) => (baseHalfWidth * (y - apexY)) / treeHeight;
  const tierShapes = [];
  for (let k = 0; k < tiers; k++) {
    const yt = k === 0 ? apexY - 4 : apexY + k * tierHeight - tierHeight * 0.45;
    const yb = apexY + (k + 1) * tierHeight;
    tierShapes.push({
      yt,
      yb,
      topHalf: k === 0 ? 0 : envelope(yt) * 0.55,
      botHalf: envelope(yb) + 16 * scale,
    });
  }

  return {
    scale,
    radius,
    width,
    height: Math.ceil(baseY + 140 * scale),
    cx,
    apexY,
    baseY,
    treeHeight,
    baseHalfWidth,
    tiers,
    tierShapes,
    trunkHalfWidth: 26 * scale,
    trunkTop: baseY - 20 * scale,
    trunkBottom: baseY + 58 * scale,
    groundY: baseY + 64 * scale,
    groundRy: 22 * scale,
    yTop: apexY + 64, // first row of ornaments, just below the star
    yBottom: baseY - 26 * scale,
  };
}

/** Half-width actually covered by branches at height y (the tiers' straight sides). */
function coverageAt(L, y) {
  let best = 0;
  for (const t of L.tierShapes) {
    if (y < t.yt || y > t.yb) continue;
    const u = (y - t.yt) / (t.yb - t.yt);
    best = Math.max(best, t.topHalf + u * (t.botHalf - t.topHalf));
  }
  return best;
}

const usableHalfWidthAt = (L, y) =>
  Math.max(0, Math.min(halfWidthAt(L, y) * 0.84, coverageAt(L, y) - 8) - L.radius);

/** Random point on the branches, away from the silhouette edge. */
function pointOnTree(L, rand, margin = 10) {
  const y = L.apexY + 30 + Math.sqrt(rand()) * (L.baseY - L.apexY - 30);
  const w = Math.max(0, Math.min(halfWidthAt(L, y), coverageAt(L, y)) - margin);
  return { x: L.cx + (rand() * 2 - 1) * w, y };
}

/** Jagged outline of one tier: needle tips along both sides and a drooping hem. */
function tierPath(L, k) {
  const { yt, yb, topHalf, botHalf } = L.tierShapes[k];
  const s = L.scale;
  const rand = prng(101 + k * 7919);
  const side = (u) => topHalf + u * (botHalf - topHalf);
  const pts = [];

  if (k === 0) pts.push([L.cx, yt]);
  else pts.push([L.cx - topHalf, yt]);

  // Left side, top to bottom: alternate points on the edge with tips poking out.
  const sideSteps = Math.max(3, Math.round((yb - yt) / (14 * s)));
  for (let i = 1; i <= sideSteps; i++) {
    const u = i / sideSteps;
    const uTip = u - 0.5 / sideSteps;
    pts.push([L.cx - side(uTip) - (2 + rand() * 5) * s, yt + uTip * (yb - yt) + (2 + rand() * 3) * s]);
    pts.push([L.cx - side(u), yt + u * (yb - yt)]);
  }

  // Hem, left to right: irregular branch tips that hang lower towards the middle.
  const sagAt = (u) => (1 - (2 * u - 1) ** 2) * 14 * s;
  const cuts = [0];
  while (cuts[cuts.length - 1] < 1) cuts.push(cuts[cuts.length - 1] + ((20 + rand() * 14) * s) / (2 * botHalf));
  cuts[cuts.length - 1] = 1;
  for (let i = 0; i < cuts.length - 1; i++) {
    const u = cuts[i] + (cuts[i + 1] - cuts[i]) * (0.35 + rand() * 0.3);
    pts.push([L.cx - botHalf + u * 2 * botHalf, yb + sagAt(u) + (6 + rand() * 6) * s]);
    const n = cuts[i + 1];
    if (n < 1) pts.push([L.cx - botHalf + n * 2 * botHalf, yb + sagAt(n) * 0.7]);
  }
  pts.push([L.cx + botHalf, yb]);

  // Right side, bottom to top.
  for (let i = sideSteps - 1; i >= 0; i--) {
    const u = i / sideSteps;
    const uTip = u + 0.5 / sideSteps;
    pts.push([L.cx + side(uTip) + (2 + rand() * 5) * s, yt + uTip * (yb - yt) + (2 + rand() * 3) * s]);
    if (i > 0 || k !== 0) pts.push([L.cx + side(u), yt + u * (yb - yt)]);
  }

  return smoothClosedPath(pts);
}

/**
 * Rounds a polygon: each vertex becomes the control point of a quadratic curve
 * joining the midpoints of its two edges. The curve stays inside the triangle
 * formed by those three points, so tips get rounded without cutting into the tier.
 */
function smoothClosedPath(pts) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = pts.length;
  const start = mid(pts[n - 1], pts[0]);
  let d = `M${f(start[0])} ${f(start[1])}`;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    d += `Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`;
  }
  return `${d}Z`;
}

/** Tier outlines as reusable <defs>, bottom tier first so upper hems overlap lower tiers. */
function renderTierDefs(L) {
  const defs = [];
  for (let k = L.tiers - 1; k >= 0; k--) defs.push(`<path id="tier${k}" d="${tierPath(L, k)}"/>`);
  return defs.join('\n    ');
}

const tierOrder = (L) => Array.from({ length: L.tiers }, (_, i) => L.tiers - 1 - i);

function renderTiers(L) {
  return tierOrder(L)
    .map((k) =>
      [
        `<use href="#tier${k}" fill="url(#pine)" stroke="#0b2e1d" stroke-opacity=".7" stroke-width="1.2" stroke-linejoin="round"/>`,
        `<use href="#tier${k}" fill="url(#tierShade)"/>`,
      ].join('\n      '),
    )
    .join('\n      ');
}

/** Hundreds of small needle tufts in four tones; lighter on the lit (left) side. */
function renderNeedles(L) {
  const rand = prng(4242);
  const tones = ['#6cc08c', '#3f9465', '#276f48', '#14492f'];
  const paths = tones.map(() => []);
  const count = Math.min(1600, Math.round(420 * L.scale * L.scale));
  for (let i = 0; i < count; i++) {
    const p = pointOnTree(L, rand, 6);
    const side = (p.x - L.cx) / (halfWidthAt(L, p.y) || 1); // -1 left … 1 right
    const tone = Math.max(0, Math.min(3, Math.floor((side + 1) * 1.6 + rand() * 1.6 - 0.4)));
    // A sprig: three needles fanning outward and downward from a point.
    const dir = side < 0 ? -1 : 1;
    const len = (6 + rand() * 6) * L.scale;
    const base = 0.35 + rand() * 0.5; // radians below horizontal
    let d = '';
    for (const da of [-0.25, 0, 0.25]) {
      const a = base + da;
      const l = len * (da === 0 ? 1 : 0.75);
      d += `M${f(p.x)} ${f(p.y)}l${f(dir * Math.cos(a) * l)} ${f(Math.sin(a) * l)}`;
    }
    paths[tone].push(d);
  }
  return paths
    .map((d, i) => `<path d="${d.join('')}" stroke="${tones[i]}" stroke-width="1.2" stroke-linecap="round" fill="none" opacity=".7"/>`)
    .join('\n      ');
}

/** Warm white fairy lights twinkling all over the branches. */
function renderFairyLights(L) {
  const rand = prng(777);
  const count = Math.min(260, Math.round(90 * L.scale * L.scale));
  const lights = [];
  for (let i = 0; i < count; i++) {
    const p = pointOnTree(L, rand, 12);
    const cls = `tw${1 + Math.floor(rand() * 3)}`;
    const delay = (-rand() * 3).toFixed(2);
    lights.push(
      `<g class="${cls}" style="animation-delay:${delay}s"><circle cx="${f(p.x)}" cy="${f(p.y)}" r="7" fill="url(#haloWarm)"/><circle cx="${f(p.x)}" cy="${f(p.y)}" r="1.6" fill="#fffbe8"/></g>`,
    );
  }
  return lights.join('\n      ');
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
    `  <ellipse cx="${f(x + r * 0.35)}" cy="${f(y + r * 0.55)}" rx="${f(r * 0.95)}" ry="${f(r * 0.7)}" fill="#000" fill-opacity=".22"/>`,
    `  <line x1="${f(x)}" y1="${f(y - r - 8)}" x2="${f(x)}" y2="${f(y - r)}" stroke="#e9d8a6" stroke-opacity=".7"/>`,
    ...renderShape(o, x, y, r).map((s) => `  ${s}`),
    `  <circle class="glint" cx="${f(x - r * 0.38)}" cy="${f(y - r * 0.38)}" r="${f(r * 0.22)}" fill="#fff" style="animation-delay:${glintDelay}s"/>`,
    `  <text x="${f(x)}" y="${f(y + 1)}" font-size="${f(emojiSize)}" text-anchor="middle" dominant-baseline="central" font-family="${EMOJI_FONT}">${escapeXml(o.emoji)}</text>`,
    `</g>`,
  ].join('\n    ');
}

function renderSkyStars(L) {
  const rand = prng(31);
  const stars = [];
  for (let i = 0; i < 40; i++) {
    const x = rand() * L.width;
    const y = rand() * L.height * 0.55;
    // Keep the sky around the tree top clear.
    if (Math.abs(x - L.cx) < 70 && y < L.apexY + 40) continue;
    const cls = `tw${1 + (i % 3)}`;
    stars.push(
      `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(0.5 + rand() * 1.1)}" fill="#dfe9ff" style="animation-delay:${(-rand() * 3).toFixed(2)}s"/>`,
    );
  }
  return stars.join('\n    ');
}

function renderSnow(L) {
  const rand = prng(1225);
  const count = Math.round(55 * L.scale);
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

function renderTopStar(L) {
  const cy = L.apexY - 8;
  const rays = [];
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    const len = k % 2 ? 46 : 70;
    rays.push(
      `M${f(L.cx)} ${f(cy)}L${f(L.cx + Math.cos(a - 0.05) * len)} ${f(cy + Math.sin(a - 0.05) * len)}L${f(L.cx + Math.cos(a + 0.05) * len)} ${f(cy + Math.sin(a + 0.05) * len)}Z`,
    );
  }
  return [
    `<circle cx="${f(L.cx)}" cy="${f(cy)}" r="80" fill="url(#starHalo)"/>`,
    `<path class="rays" d="${rays.join('')}" fill="url(#rayFade)"/>`,
    `<polygon class="star" points="${starPoints(L.cx, cy, 32, 13)}" fill="url(#starGold)" stroke="#fff3c4" stroke-width="1.5" stroke-linejoin="round" filter="url(#starglow)"/>`,
  ].join('\n  ');
}

function renderSvg(ornaments) {
  const L = computeLayout(ornaments.length);
  const points = placeOrnaments(ornaments.length, L);
  const count = ornaments.length;
  const caption =
    count === 0
      ? `Christmas ${YEAR} · the tree is bare — open a PR to hang the first ornament!`
      : `Christmas ${YEAR} · ${count} ornament${count === 1 ? '' : 's'} · open a PR to hang yours`;
  const garlands = renderGarlands(L);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="img" aria-labelledby="tree-title">
  <title id="tree-title">Community Christmas Tree ${YEAR} — ${count} ornament${count === 1 ? '' : 's'}</title>
  <!-- Auto-generated by scripts/generate-tree.js. Do not edit by hand. -->
  <defs>
    <radialGradient id="sky" cx="50%" cy="25%" r="85%">
      <stop offset="0" stop-color="#1b3a6b"/>
      <stop offset=".6" stop-color="#0c1a36"/>
      <stop offset="1" stop-color="#050a18"/>
    </radialGradient>
    <linearGradient id="pine" x1="0" y1="0" x2="1" y2=".25">
      <stop offset="0" stop-color="#3f9e6c"/>
      <stop offset=".35" stop-color="#2b7d52"/>
      <stop offset=".7" stop-color="#1c5c3b"/>
      <stop offset="1" stop-color="#0f3a25"/>
    </linearGradient>
    <linearGradient id="tierShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#021208" stop-opacity=".6"/>
      <stop offset=".3" stop-color="#021208" stop-opacity=".18"/>
      <stop offset=".75" stop-color="#021208" stop-opacity="0"/>
      <stop offset="1" stop-color="#c8f5d8" stop-opacity=".1"/>
    </linearGradient>
    <radialGradient id="shade" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#fff" stop-opacity=".5"/>
      <stop offset=".45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".35"/>
    </radialGradient>
    <radialGradient id="haloWarm"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".9"/><stop offset=".35" stop-color="#ffd27a" stop-opacity=".3"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
    ${lightDefs()}
    <radialGradient id="starHalo"><stop offset="0" stop-color="#ffe7a0" stop-opacity=".55"/><stop offset=".4" stop-color="#ffd166" stop-opacity=".15"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>
    <radialGradient id="rayFade" gradientUnits="userSpaceOnUse" cx="${f(L.cx)}" cy="${f(L.apexY - 8)}" r="70"><stop offset=".25" stop-color="#fff4c2" stop-opacity=".45"/><stop offset="1" stop-color="#fff4c2" stop-opacity="0"/></radialGradient>
    <linearGradient id="starGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff6c9"/>
      <stop offset=".45" stop-color="#ffd166"/>
      <stop offset="1" stop-color="#d99a1e"/>
    </linearGradient>
    <linearGradient id="bark" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#8a5a35"/>
      <stop offset=".5" stop-color="#5e3a20"/>
      <stop offset="1" stop-color="#3b2413"/>
    </linearGradient>
    <radialGradient id="snowGround" cx="50%" cy="35%" r="65%">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#b9cbe6"/>
    </radialGradient>
    <clipPath id="frame"><rect width="${L.width}" height="${L.height}" rx="24"/></clipPath>
    ${renderTierDefs(L)}
    <clipPath id="treeClip">
      ${tierOrder(L).map((k) => `<use href="#tier${k}"/>`).join('')}
    </clipPath>
    <!-- Needle texture: fractal noise darkens and lightens the branches in uneven patches. -->
    <filter id="needles" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045 0.11" numOctaves="3" seed="7" result="noise"/>
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0.06  0 0 0 0 0.03  2 0 0 0 -0.9" result="dark"/>
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.75  0 0 0 0 0.45  -1.8 0 0 0 0.55" result="light"/>
      <feComposite in="dark" in2="SourceAlpha" operator="in" result="darkIn"/>
      <feComposite in="light" in2="SourceAlpha" operator="in" result="lightIn"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="darkIn"/><feMergeNode in="lightIn"/></feMerge>
    </filter>
    <filter id="starglow" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="5" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>
  <style>
    .flake { fill: #fff; animation: fall linear infinite; }
    @keyframes fall {
      0% { transform: translate(0, 0); }
      50% { transform: translate(14px, ${f(L.height / 2)}px); }
      100% { transform: translate(0, ${L.height + 20}px); }
    }
    ${GARLAND_CSS}
    .tw1 { animation: twinkle 1.7s ease-in-out infinite; }
    .tw2 { animation: twinkle 2.3s ease-in-out infinite; }
    .tw3 { animation: twinkle 3.1s ease-in-out infinite; }
    @keyframes twinkle { 0%, 100% { opacity: 1; } 50% { opacity: .2; } }
    .orn { transform-box: fill-box; transform-origin: 50% 0; animation: swing 4s ease-in-out infinite; }
    @keyframes swing { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
    .glint { animation: glint 3s ease-in-out infinite; }
    @keyframes glint { 0%, 100% { opacity: .3; } 50% { opacity: .95; } }
    .star { transform-box: fill-box; transform-origin: center; animation: pulse 2.6s ease-in-out infinite; }
    @keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.1); } }
    .rays { transform-box: fill-box; transform-origin: center; animation: spin 40s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
  </style>

  <g clip-path="url(#frame)">
  <rect width="100%" height="100%" fill="url(#sky)"/>
  <g id="sky-stars">
    ${renderSkyStars(L)}
  </g>

  <ellipse cx="${f(L.cx)}" cy="${f(L.groundY)}" rx="${f(L.baseHalfWidth + 80)}" ry="${f(L.groundRy)}" fill="url(#snowGround)"/>
  <ellipse cx="${f(L.cx + 20)}" cy="${f(L.groundY - 4)}" rx="${f(L.baseHalfWidth * 0.75)}" ry="${f(L.groundRy * 0.5)}" fill="#0b1830" fill-opacity=".35" filter="url(#soft)"/>
  <rect x="${f(L.cx - L.trunkHalfWidth)}" y="${f(L.trunkTop)}" width="${f(2 * L.trunkHalfWidth)}" height="${f(L.trunkBottom - L.trunkTop)}" rx="4" fill="url(#bark)"/>

  <g id="tree" filter="url(#needles)">
      ${renderTiers(L)}
  </g>
  <g id="decorations" clip-path="url(#treeClip)">
      ${renderNeedles(L)}
      ${garlands.draped}
  </g>
  <g id="fairy-lights">
      ${renderFairyLights(L)}
  </g>
  <g id="bulbs">
      ${garlands.bulbs}
  </g>

  <g id="ornaments">
    ${ornaments.map((o, i) => renderOrnament(o, points[i], L.radius, i)).join('\n    ')}
  </g>

  ${renderTopStar(L)}

  <g id="snow">
    ${renderSnow(L)}
  </g>
  </g>

  <text x="${f(L.cx)}" y="${L.height - 18}" text-anchor="middle" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-size="15" fill="#cfe0ff" fill-opacity=".85">${escapeXml(caption)}</text>
</svg>
`;
}

const placeOrnaments = (count, L) => place(count, L, usableHalfWidthAt);

module.exports = { computeLayout, placeOrnaments, renderSvg };
