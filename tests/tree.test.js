'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateOrnament, checkPullRequestScope, isSingleEmoji } = require('../scripts/validate');
const {
  escapeXml,
  escapeMarkdown,
  computeLayout,
  placeOrnaments,
  renderSvg,
  updateReadme,
} = require('../scripts/generate-tree');

const valid = { username: 'octocat', color: '#e63946', emoji: '🐙', shape: 'bauble', message: 'Hi!' };

test('accepts a valid ornament and fills defaults', () => {
  const { errors, ornament } = validateOrnament({ username: 'OctoCat', color: '#ABCDEF' }, 'octocat.json');
  assert.deepEqual(errors, []);
  assert.deepEqual(ornament, { username: 'OctoCat', color: '#abcdef', emoji: '🎄', shape: 'bauble', message: '' });
});

test('rejects bad fields', () => {
  const cases = [
    [{ ...valid, username: 'someone-else' }, /must match the filename/],
    [{ ...valid, username: '-bad-' }, /valid GitHub username/],
    [{ ...valid, color: 'red' }, /hex code/],
    [{ ...valid, color: '#fff' }, /hex code/],
    [{ ...valid, shape: 'cube' }, /"shape"/],
    [{ ...valid, emoji: '🐙🐙' }, /one emoji/],
    [{ ...valid, emoji: 'a' }, /one emoji/],
    [{ ...valid, message: 'x'.repeat(81) }, /maximum is 80/],
    [{ ...valid, message: 'two\nlines' }, /single line/],
    [{ ...valid, extra: true }, /Unknown field/],
    [[], /single JSON object/],
  ];
  for (const [data, pattern] of cases) {
    const { errors } = validateOrnament(data, 'octocat.json');
    assert.ok(errors.some((e) => pattern.test(e)), `expected ${pattern} for ${JSON.stringify(data)}, got ${errors}`);
  }
});

test('accepts compound emojis as one character', () => {
  for (const e of ['👩‍💻', '🇪🇸', '❄️', '1️⃣', '👋🏽']) assert.ok(isSingleEmoji(e), e);
});

test('message length counts characters, not UTF-16 units', () => {
  const { errors } = validateOrnament({ ...valid, message: '🎄'.repeat(80) }, 'octocat.json');
  assert.deepEqual(errors, []);
});

test('PR scope: contributors may only touch their own ornament', () => {
  const author = 'octocat';
  const ok = checkPullRequestScope({ changes: [{ status: 'A', file: 'ornaments/OctoCat.json' }], author, association: 'NONE' });
  assert.deepEqual(ok, []);

  const other = checkPullRequestScope({ changes: [{ status: 'M', file: 'ornaments/mona.json' }], author, association: 'NONE' });
  assert.equal(other.length, 1);

  const outside = checkPullRequestScope({ changes: [{ status: 'M', file: 'README.md' }], author, association: 'CONTRIBUTOR' });
  assert.equal(outside.length, 1);

  const maintainer = checkPullRequestScope({
    changes: [{ status: 'M', file: 'scripts/validate.js' }, { status: 'D', file: 'ornaments/mona.json' }],
    author,
    association: 'OWNER',
  });
  assert.deepEqual(maintainer, []);
});

test('escapes XML and Markdown', () => {
  assert.equal(escapeXml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
  assert.equal(escapeMarkdown('[x](y) *b*'), '\\[x\\]\\(y\\) \\*b\\*');
});

test('user text cannot inject markup into the SVG', () => {
  const svg = renderSvg([{ ...valid, message: '</title><script>alert(1)</script>' }]);
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;'));
});

test('ornaments stay inside the tree and do not overlap', () => {
  for (const n of [1, 7, 40, 41, 100, 250]) {
    const L = computeLayout(n);
    const points = placeOrnaments(n, L);
    for (const p of points) {
      assert.ok(p.y >= L.yTop && p.y <= L.yBottom, `y out of range for n=${n}`);
      const half = (L.baseHalfWidth * (p.y - L.apexY)) / L.treeHeight;
      assert.ok(Math.abs(p.x - L.cx) + L.radius <= half + 1e-6, `x outside the tree for n=${n}`);
    }
    let minGap = Infinity;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        minGap = Math.min(minGap, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
    if (n > 1) assert.ok(minGap >= 2 * L.radius * 0.9, `ornaments overlap for n=${n} (min distance ${minGap.toFixed(1)})`);
  }
});

test('layout scales with the number of ornaments', () => {
  assert.equal(computeLayout(40).radius, 14);
  assert.equal(computeLayout(41).radius, 10);
  assert.ok(computeLayout(400).height > computeLayout(100).height);
  assert.ok(computeLayout(400).tiers > 3);
});

test('rendering is deterministic', () => {
  const list = [valid, { ...valid, username: 'mona', shape: 'gift' }];
  assert.equal(renderSvg(list), renderSvg(list));
});

test('README section is replaced between markers', () => {
  const readme = 'intro\n<!-- ORNAMENTS_START -->\nold\n<!-- ORNAMENTS_END -->\noutro';
  const out = updateReadme(readme, [valid]);
  assert.match(out, /^intro\n<!-- ORNAMENTS_START -->/);
  assert.match(out, /- 🐙 \[@octocat\]\(https:\/\/github\.com\/octocat\) — Hi\\!/);
  assert.match(out, /<!-- ORNAMENTS_END -->\noutro$/);
  assert.ok(!out.includes('old'));
  assert.throws(() => updateReadme('no markers', [valid]));
});
