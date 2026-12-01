#!/usr/bin/env node
'use strict';

/**
 * Renders both tree styles from every file in ornaments/ and refreshes the
 * contributor list between the ORNAMENTS markers in README.md:
 *   assets/tree.svg        classic, painterly tree   (scripts/tree/classic.js)
 *   assets/tree-pixel.svg  GitHub-style pixel tree   (scripts/tree/pixel.js)
 * Both share the same ornament placement rules and garlands (scripts/tree/garlands.js).
 *
 * Usage: node scripts/generate-tree.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { loadOrnaments } = require('./validate');
const { escapeXml } = require('./tree/common');
const classic = require('./tree/classic');
const pixel = require('./tree/pixel');

const ROOT = process.env.TREE_ROOT ? path.resolve(process.env.TREE_ROOT) : path.resolve(__dirname, '..');
const SVG_PATH = path.join(ROOT, 'assets', 'tree.svg');
const PIXEL_SVG_PATH = path.join(ROOT, 'assets', 'tree-pixel.svg');
const README_PATH = path.join(ROOT, 'README.md');
const MARKER_START = '<!-- ORNAMENTS_START -->';
const MARKER_END = '<!-- ORNAMENTS_END -->';

/** Backslash-escapes every ASCII punctuation character so user text renders literally in Markdown. */
function escapeMarkdown(str = '') {
  return String(str).replace(/[!-/:-@[-`{-~]/g, '\\$&');
}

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

  const svgChanged = writeIfChanged(SVG_PATH, classic.renderSvg(ornaments));
  const pixelChanged = writeIfChanged(PIXEL_SVG_PATH, pixel.renderSvg(ornaments));
  const readmeChanged = writeIfChanged(README_PATH, updateReadme(fs.readFileSync(README_PATH, 'utf8'), ornaments));

  console.log(`🎄 ${ornaments.length} ornament(s) rendered.`);
  console.log(`   assets/tree.svg ${svgChanged ? 'updated' : 'unchanged'}`);
  console.log(`   assets/tree-pixel.svg ${pixelChanged ? 'updated' : 'unchanged'}`);
  console.log(`   README.md ${readmeChanged ? 'updated' : 'unchanged'}`);
}

if (require.main === module) main();

module.exports = {
  escapeXml,
  escapeMarkdown,
  // The classic tree stays the default export for backwards compatibility.
  computeLayout: classic.computeLayout,
  placeOrnaments: classic.placeOrnaments,
  renderSvg: classic.renderSvg,
  pixel,
  renderReadmeSection,
  updateReadme,
};
