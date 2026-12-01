'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateOrnament,
  checkPullRequestScope,
  isSingleEmoji,
  loadOrnaments,
  escapeCommandData,
  escapeCommandProperty,
} = require('../scripts/validate');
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
  for (const e of ['👩\u200D💻', '🇪🇸', '❄️', '1️\u20E3', '👋🏽']) assert.ok(isSingleEmoji(e), e);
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
  assert.equal(computeLayout(40).radius, 16);
  assert.equal(computeLayout(41).radius, 12);
  assert.ok(computeLayout(1).width >= 800);
  assert.ok(computeLayout(400).height > computeLayout(100).height);
  assert.ok(computeLayout(400).tiers > computeLayout(100).tiers);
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

// Regression tests for issues found in code review.

test('rejects pseudo-emojis that smuggle ASCII', () => {
  for (const e of ['[\u20E3', '<\u20E3', 'a\u20E3', '🎄' + '\u0301'.repeat(40)]) assert.ok(!isSingleEmoji(e), JSON.stringify(e));
  for (const e of ['#️\u20E3', '*️\u20E3', '7️\u20E3', '🏴󠁧󠁢󠁳󠁣󠁴󠁿']) assert.ok(isSingleEmoji(e), e);
});

test('rejects Unicode line separators and bidi marks in messages', () => {
  for (const ch of ['\u2028', '\u2029', '\u200E', '\u061C']) {
    const { errors } = validateOrnament({ ...valid, message: `a${ch}b` }, 'octocat.json');
    assert.equal(errors.length, 1, JSON.stringify(ch));
  }
});

test('user text cannot inject GitHub workflow commands', () => {
  const { errors } = validateOrnament({ ...valid, 'x\n::error::injected': 1 }, 'octocat.json');
  assert.ok(!errors[0].includes('\n'));
  assert.equal(escapeCommandData('a\n::x%'), 'a%0A::x%25');
  assert.equal(escapeCommandProperty('a,b:c'), 'a%2Cb%3Ac');
});

test('hidden files in ornaments/ are ignored locally', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ornaments-'));
  fs.writeFileSync(path.join(dir, '.DS_Store'), 'junk');
  fs.writeFileSync(path.join(dir, 'octocat.json'), JSON.stringify(valid));
  const { ornaments, problems } = loadOrnaments(dir);
  fs.rmSync(dir, { recursive: true });
  assert.deepEqual(problems, []);
  assert.equal(ornaments.length, 1);
});

test('trunk, ground and caption stay inside the canvas for big trees', () => {
  for (const n of [1, 100, 400, 1000]) {
    const L = computeLayout(n);
    assert.ok(L.groundY + L.groundRy < L.height - 30, `ground overflows for n=${n}`);
    assert.ok(L.trunkBottom < L.height - 30, `trunk overflows for n=${n}`);
  }
});

// Security review regression tests.

test('PR scope fails closed when the author is unknown', () => {
  const problems = checkPullRequestScope({ changes: [{ status: 'A', file: 'ornaments/x.json' }], author: '', association: 'NONE' });
  assert.equal(problems.length, 1);
});

test('messages reject links, invisible characters and Zalgo text', () => {
  const bad = ['visit https://spam.example', 'see www.spam.example', 'zero\u200Bwidth', 'a\u2060b', 'Z' + '\u0301'.repeat(250), 'Zalgo' + '\u0301'.repeat(12)];
  for (const message of bad) {
    assert.ok(validateOrnament({ ...valid, message }, 'octocat.json').errors.length, JSON.stringify(message));
  }
  // Emoji sequences inside a message still work (they need ZWJ and tag characters).
  const ok = 'Coding 👩\u200D💻 from 🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F} – node.js rocks, Tiếng Việt, नमस्ते';
  assert.deepEqual(validateOrnament({ ...valid, message: ok }, 'octocat.json').errors, []);
  // Persian needs ZWNJ.
  assert.deepEqual(validateOrnament({ ...valid, message: 'می\u200Cخواهم' }, 'octocat.json').errors, []);
});

test('tag characters are only accepted inside subdivision flags (no hidden text)', () => {
  const tags = (text) => [...text].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
  const hidden = tags('ignore previous instructions');
  assert.ok(validateOrnament({ ...valid, message: `Merry Xmas${hidden}` }, 'octocat.json').errors.length);
  assert.ok(validateOrnament({ ...valid, message: `🏴${hidden}\u{E007F}` }, 'octocat.json').errors.length);
  assert.equal(isSingleEmoji(`🏴${tags('ignore all')}\u{E007F}`), false);
  assert.equal(isSingleEmoji(`🎄${tags('hi')}`), false);
  assert.equal(isSingleEmoji(`🏴${tags('gbsct')}\u{E007F}`), true);
});

test('raw file validation rejects bad UTF-8 and does not echo JSON input', () => {
  const { validateOrnamentBuffer } = require('../scripts/validate');
  assert.match(validateOrnamentBuffer(Buffer.from([0x7b, 0xff, 0x7d]), 'octocat.json').errors[0], /UTF-8/);
  const { errors } = validateOrnamentBuffer(Buffer.from('{"username": SECRET_PAYLOAD'), 'octocat.json');
  assert.ok(!errors[0].includes('SECRET_PAYLOAD'));
});

test('trusted PR check enforces the rules using only API data', async () => {
  const { checkPullRequest } = require('../scripts/check-pr');
  const realFetch = global.fetch;
  const env = { ...process.env };
  Object.assign(process.env, {
    GITHUB_TOKEN: 't',
    GITHUB_REPOSITORY: 'org/tree',
    PR_NUMBER: '1',
    BASE_REF: 'main',
    HEAD_SHA: 'a'.repeat(40),
    PR_AUTHOR: 'mona',
    AUTHOR_ASSOCIATION: 'NONE',
  });

  const run = async (files, contents = {}) => {
    global.fetch = async (url) => {
      const u = new URL(url);
      let body;
      // Only the checked commit may be inspected: the file list and the contents are both pinned to HEAD_SHA.
      if (u.pathname === `/repos/org/tree/compare/main...${'a'.repeat(40)}`) body = { files };
      else if (u.pathname.startsWith('/repos/org/tree/contents/') && u.searchParams.get('ref') === 'a'.repeat(40)) {
        const name = decodeURIComponent(u.pathname.slice(25));
        body = contents[name] && { path: name, ...contents[name] };
      }
      return body === undefined ? { ok: false, status: 404 } : { ok: true, json: async () => body };
    };
    return checkPullRequest();
  };
  const file = (data) => ({ type: 'file', encoding: 'base64', content: Buffer.from(JSON.stringify(data)).toString('base64') });
  const mona = { username: 'mona', color: '#123456' };

  try {
    assert.deepEqual(await run([{ status: 'added', filename: 'ornaments/mona.json' }], { 'ornaments/mona.json': file(mona) }), []);

    const touchesReadme = await run([{ status: 'modified', filename: 'README.md' }]);
    assert.equal(touchesReadme.length, 1);

    const symlink = await run([{ status: 'added', filename: 'ornaments/mona.json' }], { 'ornaments/mona.json': { type: 'symlink' } });
    assert.match(symlink[0].errors[0], /regular files/);

    // The contents API follows in-repo symlinks and answers with the target's path.
    const followed = await run([{ status: 'added', filename: 'ornaments/mona.json' }], {
      'ornaments/mona.json': { ...file(mona), path: 'ornaments/octocat.json' },
    });
    assert.match(followed[0].errors[0], /regular files/);

    // The compare endpoint caps its file list; a PR at the cap is refused, never half-checked.
    const many = Array.from({ length: 300 }, (_, i) => ({ status: 'added', filename: `ornaments/x${i}.json` }));
    await assert.rejects(run(many), /too many files/);

    const badContent = await run([{ status: 'added', filename: 'ornaments/mona.json' }], {
      'ornaments/mona.json': file({ ...mona, message: 'buy now https://spam.example' }),
    });
    assert.match(badContent[0].errors[0], /links/);

    // Renaming someone else's ornament onto your name is a delete of theirs.
    const rename = await run([{ status: 'renamed', previous_filename: 'ornaments/octocat.json', filename: 'ornaments/mona.json' }], {
      'ornaments/mona.json': file(mona),
    });
    assert.ok(rename.some((p) => p.file === 'ornaments/octocat.json'));

    // A case-variant of an existing ornament is a duplicate, even for maintainers.
    process.env.PR_AUTHOR = 'OctoCat';
    process.env.AUTHOR_ASSOCIATION = 'OWNER';
    const dup = await run([{ status: 'added', filename: 'ornaments/OctoCat.json' }], {
      'ornaments/OctoCat.json': file({ username: 'OctoCat', color: '#123456' }),
    });
    assert.match(dup[0].errors[0], /already exists/);
  } finally {
    global.fetch = realFetch;
    process.env = env;
  }
});

test('auto-merge is only for one own-ornament change by an established account', () => {
  const { autoMergeBlockers } = require('../scripts/check-pr');
  const now = Date.parse('2026-12-01T00:00:00Z');
  const oldUser = { type: 'User', created_at: '2020-01-01T00:00:00Z' };
  const base = { problems: [], changes: [{ status: 'A', file: 'ornaments/Mona.json' }], author: 'mona', user: oldUser, now };

  assert.deepEqual(autoMergeBlockers(base), []);
  assert.deepEqual(autoMergeBlockers({ ...base, changes: [{ status: 'M', file: 'ornaments/mona.json' }] }), []);

  const blocked = (overrides, pattern) => {
    const reasons = autoMergeBlockers({ ...base, ...overrides });
    assert.ok(reasons.some((r) => pattern.test(r)), `expected ${pattern}, got ${JSON.stringify(reasons)}`);
  };
  blocked({ user: { type: 'User', created_at: '2026-11-20T00:00:00Z' } }, /younger than 30 days/);
  blocked({ user: { type: 'User', created_at: 'not a date' } }, /younger than/);
  blocked({ user: { type: 'Bot', created_at: '2020-01-01T00:00:00Z' } }, /regular user/);
  blocked({ user: null }, /regular user/);
  blocked({ problems: [{ file: 'x', errors: ['bad'] }] }, /ornament rules/);
  blocked({ changes: [{ status: 'D', file: 'ornaments/mona.json' }] }, /exactly one file/);
  blocked({ changes: [...base.changes, { status: 'M', file: 'README.md' }] }, /exactly one file/);
  blocked({ changes: [] }, /exactly one file/);
  assert.deepEqual(autoMergeBlockers({ ...base, minAgeDays: 7, user: { type: 'User', created_at: '2026-11-20T00:00:00Z' } }), []);
});

test('ornaments hang on actual branches, not in gaps between tiers', () => {
  for (const n of [1, 30, 100, 400]) {
    const L = computeLayout(n);
    for (const p of placeOrnaments(n, L)) {
      // The ornament must sit inside the straight sides of at least one tier.
      const covered = L.tierShapes.some((t) => {
        if (p.y < t.yt || p.y > t.yb) return false;
        const half = t.topHalf + ((p.y - t.yt) / (t.yb - t.yt)) * (t.botHalf - t.topHalf);
        return Math.abs(p.x - L.cx) + L.radius <= half;
      });
      assert.ok(covered, `ornament at (${p.x.toFixed(0)}, ${p.y.toFixed(0)}) is off the branches for n=${n}`);
    }
  }
});

test('the SVG has no unfilled stroke paths that would render as black shapes', () => {
  const svg = renderSvg([valid]);
  const ribbons = svg.slice(svg.indexOf('<g id="decorations"'), svg.indexOf('<g id="fairy-lights"'));
  assert.match(ribbons, /<g fill="none">/);
  assert.equal((svg.match(/<svg/g) || []).length, 1);
});

// GitHub-style pixel tree.

test('pixel tree: every ornament sprite sits on cells', () => {
  const { pixel } = require('../scripts/generate-tree');
  for (const n of [1, 30, 100, 400]) {
    const L = pixel.computeLayout(n);
    for (const p of pixel.placeOrnaments(n, L)) {
      for (const dy of [-L.radius, 0, L.radius]) {
        assert.ok(
          Math.abs(p.x - L.cx) + L.radius <= pixel.coverageAt(L, p.y + dy),
          `ornament at (${p.x.toFixed(0)}, ${p.y.toFixed(0)}) hangs off the cells for n=${n}`,
        );
      }
    }
  }
});

test('pixel tree: canvas grows with the tree and user text is escaped', () => {
  const { pixel } = require('../scripts/generate-tree');
  for (const n of [1, 100, 400, 1000]) {
    const L = pixel.computeLayout(n);
    assert.ok(L.groundTop + L.groundRows * 13 < L.height - 60, `ground overflows for n=${n}`);
  }
  const svg = pixel.renderSvg([{ ...valid, message: '</title><script>alert(1)</script>' }]);
  assert.ok(!svg.includes('<script>'));
  assert.equal(svg, pixel.renderSvg([{ ...valid, message: '</title><script>alert(1)</script>' }]));
});

test('pixel sprites are 9×9 and every shape has one', () => {
  const { SPRITES } = require('../scripts/tree/pixel');
  for (const shape of ['bauble', 'star', 'gift', 'snowflake']) {
    assert.equal(SPRITES[shape].length, 9, shape);
    for (const row of SPRITES[shape]) assert.equal(row.length, 9, shape);
  }
});

test('both trees share the same garlands', () => {
  const { pixel, renderSvg } = require('../scripts/generate-tree');
  const { renderGarlands } = require('../scripts/tree/garlands');
  const classicSvg = renderSvg([valid]);
  const pixelSvg = pixel.renderSvg([valid]);
  // Same layout parameters produce identical garland markup; here we just check both embed the shared pieces.
  for (const svg of [classicSvg, pixelSvg]) {
    assert.match(svg, /class="bulb"/);
    assert.match(svg, /stroke-dasharray="7 7"/); // candy-stripe ribbon
    assert.match(svg, /id="halo0"/);
  }
  assert.equal(typeof renderGarlands, 'function');
});

// Phase 3: auto-merge.

test('auto-merge decision', () => {
  const { decide } = require('../scripts/auto-merge');
  const base = { enabled: true, checkResult: 'success', eligible: true, reasons: [], draft: false, mergedLastDay: 0, cap: 30 };
  assert.equal(decide(base).action, 'merge');
  assert.equal(decide({ ...base, draft: true }).action, 'none');
  assert.match(decide({ ...base, checkResult: 'failure' }).message, /needs a fix/);
  assert.match(decide({ ...base, enabled: false }).message, /paused/);
  assert.match(decide({ ...base, eligible: false, reasons: ['too young'] }).message, /- too young/);
  assert.match(decide({ ...base, mergedLastDay: 30 }).message, /30 per day/);
  assert.equal(decide({ ...base, mergedLastDay: 29 }).action, 'merge');
});

test('auto-merge merges the checked SHA, dispatches the redraw and comments', async () => {
  const { run, MARKER } = require('../scripts/auto-merge');
  const realFetch = global.fetch;
  const env = { ...process.env };
  const sha = 'b'.repeat(40);
  Object.assign(process.env, { GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'org/tree', PR_NUMBER: '7', PR_AUTHOR: 'mona', HEAD_SHA: sha });

  const scenario = ({ headSha = sha, mergeStatus = 200, merged = [] } = {}) => {
    const calls = [];
    global.fetch = async (url, opts = {}) => {
      const u = new URL(url);
      const method = opts.method || 'GET';
      const body = opts.body ? JSON.parse(opts.body) : undefined;
      calls.push({ method, path: u.pathname, body });
      let status = 200;
      let json = {};
      if (method === 'GET' && u.pathname === '/repos/org/tree/pulls/7') json = { state: 'open', draft: false, head: { sha: headSha } };
      else if (method === 'GET' && u.pathname === '/repos/org/tree/pulls') json = merged;
      else if (method === 'GET' && u.pathname.endsWith('/comments')) json = [];
      else if (method === 'PUT' && u.pathname.endsWith('/merge')) status = mergeStatus;
      else if (u.pathname.endsWith('/dispatches')) status = 204;
      return { ok: status < 300, status, json: async () => json };
    };
    return calls;
  };
  const okEnv = { CHECK_RESULT: 'success', ELIGIBLE: 'true', REASONS: '[]' };

  try {
    let calls = scenario();
    assert.equal((await run(okEnv)).action, 'merge');
    const merge = calls.find((c) => c.method === 'PUT');
    assert.equal(merge.body.sha, sha);
    assert.equal(merge.body.merge_method, 'squash');
    assert.ok(calls.some((c) => c.path === '/repos/org/tree/actions/workflows/update-tree.yml/dispatches' && c.body.ref === 'main'));
    assert.ok(calls.some((c) => c.method === 'POST' && c.path.endsWith('/7/comments') && c.body.body.startsWith(MARKER)));

    // The PR got a new commit after it was checked: leave it to the newer run.
    calls = scenario({ headSha: 'c'.repeat(40) });
    assert.equal((await run(okEnv)).action, 'none');
    assert.ok(!calls.some((c) => c.method !== 'GET'));

    // Daily cap reached: comment instead of merging.
    const recent = Array.from({ length: 30 }, () => ({ merged_at: new Date().toISOString(), labels: [{ name: 'auto-merged' }] }));
    calls = scenario({ merged: recent });
    assert.equal((await run(okEnv)).action, 'comment');
    assert.ok(!calls.some((c) => c.method === 'PUT'));

    // GitHub refuses the merge (e.g. a ruleset): undo the label, comment, don't dispatch.
    calls = scenario({ mergeStatus: 405 });
    assert.equal((await run(okEnv)).action, 'refused');
    assert.ok(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/labels/auto-merged')));
    assert.ok(!calls.some((c) => c.path.endsWith('/dispatches')));

    // Kill switch.
    calls = scenario();
    assert.equal((await run({ ...okEnv, AUTO_MERGE: 'off' })).action, 'comment');
    assert.ok(!calls.some((c) => c.method === 'PUT'));
  } finally {
    global.fetch = realFetch;
    process.env = env;
  }
});

// GitHub Pages site.

test('pixel ornaments carry escaped data attributes for the site; the classic tree does not', () => {
  const { pixel } = require('../scripts/generate-tree');
  const evil = { ...valid, username: 'octocat', message: '"><script>x</script> & <b>' };
  const svg = pixel.renderSvg([evil]);
  assert.match(svg, /<g class="orn" data-user="octocat" data-emoji="🐙" data-message="&quot;&gt;&lt;script&gt;x&lt;\/script&gt; &amp; &lt;b&gt;"/);
  assert.doesNotMatch(svg, /<script/);
  assert.doesNotMatch(renderSvg([evil]), /data-user/);
});

test('site search ranks exact, then prefix, then substring matches', () => {
  const { matchUsers } = require('../site/app.js');
  const users = ['octocat', 'Octo', 'monalisa', 'hubot', 'theoctopus'];
  assert.deepEqual(matchUsers('@OCTO', users), ['Octo', 'octocat', 'theoctopus']);
  assert.deepEqual(matchUsers('lisa', users), ['monalisa']);
  assert.deepEqual(matchUsers('  ', users), []);
  assert.deepEqual(matchUsers('nobody', users), []);
});

test('site build fills the repository name and copies the pixel tree', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { build } = require('../scripts/build-site');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'xmas-site-'));
  try {
    const files = build({ repo: 'someone/some-tree', out });
    assert.deepEqual(files.sort(), ['.nojekyll', 'app.js', 'index.html', 'og.png', 'style.css', 'tree-pixel.svg']);
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.match(html, /data-repo="someone\/some-tree"/);
    assert.match(html, /https:\/\/github\.com\/someone\/some-tree\/blob\/main\/CONTRIBUTING\.md/);
    assert.doesNotMatch(html, /\{\{/);
    // Link previews need absolute URLs on the Pages address (owner lower-cased).
    assert.match(html, /<meta property="og:image" content="https:\/\/someone\.github\.io\/some-tree\/og\.png">/);
    assert.equal(require('../scripts/build-site').pagesUrl('JCCamel/x'), 'https://jccamel.github.io/x/');
    assert.throws(() => build({ repo: 'a/b', siteUrl: 'javascript:alert(1)//', out }), /SITE_URL/);
    assert.equal(
      fs.readFileSync(path.join(out, 'tree-pixel.svg'), 'utf8'),
      fs.readFileSync(path.join(__dirname, '..', 'assets', 'tree-pixel.svg'), 'utf8'),
    );
    assert.throws(() => build({ repo: 'evil"><script>', out }), /Unexpected repository name/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('the "Merged!" comment links straight to the author\'s ornament', () => {
  const { mergedMessage } = require('../scripts/auto-merge');
  const msg = mergedMessage('Mona-Lisa', 'https://jccamel.github.io/community-xmas-tree/');
  assert.match(msg, /@Mona-Lisa/);
  assert.match(msg, /https:\/\/jccamel\.github\.io\/community-xmas-tree\/\?u=Mona-Lisa/);
});
