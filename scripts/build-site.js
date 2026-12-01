#!/usr/bin/env node
'use strict';

/**
 * Assembles the GitHub Pages site into _site/: the files in site/ plus the pixel tree.
 * Used by .github/workflows/pages.yml; run it locally to preview:
 *
 *   node scripts/build-site.js && npx serve _site     (or any static server)
 *
 * Env: GITHUB_REPOSITORY (owner/name) for the links; defaults to this repository.
 *      SITE_URL (optional) overrides the public address used by link previews.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '_site');
const DEFAULT_REPO = 'jccamel/community-xmas-tree';

/** The project-site address GitHub Pages gives owner/name: https://owner.github.io/name/ */
function pagesUrl(repo) {
  const [owner, name] = repo.split('/');
  return `https://${owner.toLowerCase()}.github.io/${name}/`;
}

function build({ repo = process.env.GITHUB_REPOSITORY || DEFAULT_REPO, siteUrl = process.env.SITE_URL, out = OUT } = {}) {
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo)) throw new Error(`Unexpected repository name: ${repo}`);
  const site = siteUrl || pagesUrl(repo);
  if (!/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/(?:[A-Za-z0-9._~-]+\/)*$/.test(site)) {
    throw new Error(`SITE_URL must be an https:// address ending in "/": ${site}`);
  }

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8').replaceAll('{{REPO}}', repo).replaceAll('{{SITE_URL}}', site);
  if (html.includes('{{')) throw new Error('index.html has an unknown placeholder.');
  fs.writeFileSync(path.join(out, 'index.html'), html);

  for (const file of ['style.css', 'app.js', 'og.png']) fs.copyFileSync(path.join(ROOT, 'site', file), path.join(out, file));
  fs.copyFileSync(path.join(ROOT, 'assets', 'tree-pixel.svg'), path.join(out, 'tree-pixel.svg'));
  // Serve files as-is (no Jekyll processing).
  fs.writeFileSync(path.join(out, '.nojekyll'), '');

  return fs.readdirSync(out);
}

if (require.main === module) {
  const files = build();
  console.log(`✔ Site built in _site/: ${files.join(', ')}`);
}

module.exports = { build, pagesUrl };
