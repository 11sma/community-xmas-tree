/* Community Xmas Tree — GitHub Pages site. No dependencies.
   Loads tree-pixel.svg inline so every ornament (<g class="orn" data-user=…>) can be
   hovered, focused, clicked and searched. All user text is set with textContent. */
(function () {
  'use strict';

  /** Ranks usernames for a query: exact match, then prefix, then substring. */
  function matchUsers(query, users) {
    const q = String(query || '').trim().replace(/^@/, '').toLowerCase();
    if (!q) return [];
    const exact = [];
    const prefix = [];
    const inside = [];
    for (const u of users) {
      const l = u.toLowerCase();
      if (l === q) exact.push(u);
      else if (l.startsWith(q)) prefix.push(u);
      else if (l.includes(q)) inside.push(u);
    }
    return exact.concat(prefix, inside);
  }

  // Node (unit tests) stops here.
  if (typeof document === 'undefined') {
    module.exports = { matchUsers };
    return;
  }

  const repo = document.documentElement.dataset.repo;
  const $ = (id) => document.getElementById(id);
  const els = {
    tree: $('tree'),
    count: $('count'),
    form: $('search'),
    q: $('q'),
    share: $('share'),
    status: $('status'),
    people: $('people'),
    usernames: $('usernames'),
    tip: $('tip'),
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ornaments = new Map(); // lower-case username -> { user, emoji, message, node }
  let svg = null;
  let tipFor = null;
  let tipTimer = 0;
  let lastPointer = 'mouse';

  const profileUrl = (user) => `https://github.com/${encodeURIComponent(user)}`;
  const avatarUrl = (user, size) => `https://github.com/${encodeURIComponent(user)}.png?size=${size}`;

  function makeAvatar(user, size, cls) {
    const img = document.createElement('img');
    img.className = cls;
    img.src = avatarUrl(user, size * 2);
    img.width = size;
    img.height = size;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    return img;
  }

  // ---------------------------------------------------------------- tooltip

  function showTip(o) {
    const tip = els.tip;
    tip.querySelector('.x-tip-avatar')?.remove();
    tip.prepend(makeAvatar(o.user, 44, 'x-tip-avatar'));
    tip.querySelector('.x-tip-user').textContent = `${o.emoji} @${o.user}`;
    tip.querySelector('.x-tip-msg').textContent = o.message;
    tip.querySelector('.x-tip-hint').textContent =
      lastPointer === 'touch' ? 'Tap again to open profile ↗' : 'Click to open profile ↗';
    tip.hidden = false;
    tipFor = o;
    placeTip();
  }

  /** Keeps the (position: fixed) card next to its ornament, above it when there is room. */
  function placeTip() {
    if (!tipFor) return;
    const tip = els.tip;
    const r = tipFor.node.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const margin = 12;
    let left = r.left + r.width / 2 - t.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - t.width - margin));
    let top = r.top - t.height - 10;
    if (top < margin) top = r.bottom + 10;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function hideTip() {
    window.clearTimeout(tipTimer);
    els.tip.hidden = true;
    tipFor = null;
  }

  function openProfile(o) {
    window.open(profileUrl(o.user), '_blank', 'noopener');
  }

  // ---------------------------------------------------------------- search

  function setHighlight(users) {
    for (const o of ornaments.values()) o.node.classList.toggle('x-match', users.includes(o.user));
    svg.classList.toggle('x-searching', users.length > 0);
    for (const b of els.people.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(users.length === 1 && users[0] === b.dataset.user));
    }
  }

  function setUrlUser(user) {
    const url = new URL(window.location.href);
    if (user) url.searchParams.set('u', user);
    else url.searchParams.delete('u');
    window.history.replaceState(null, '', url);
    els.share.hidden = !user;
  }

  function setStatus(parts) {
    els.status.replaceChildren(
      ...parts.map((p) => {
        if (typeof p === 'string') return document.createTextNode(p);
        const s = document.createElement('strong');
        s.textContent = p.strong;
        return s;
      }),
    );
  }

  /** Highlights matches for the query. `focus` scrolls to a single match and shows its card. */
  function search(query, { focus = false } = {}) {
    const matches = matchUsers(query, [...ornaments.values()].map((o) => o.user));
    hideTip();
    if (!String(query).trim()) {
      setHighlight([]);
      setStatus([]);
      setUrlUser(null);
      return;
    }
    if (!matches.length) {
      setHighlight([]);
      setStatus(['No ornament for ', { strong: query.trim() }, ' yet. Hang one!']);
      setUrlUser(null);
      return;
    }
    const best = matches[0].toLowerCase() === query.trim().replace(/^@/, '').toLowerCase() || matches.length === 1;
    const shown = best ? [matches[0]] : matches;
    setHighlight(shown);
    if (best) {
      setStatus(['Found ', { strong: `@${shown[0]}` }]);
      setUrlUser(shown[0]);
      if (focus) {
        const o = ornaments.get(shown[0].toLowerCase());
        o.node.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
        // Wait for the smooth scroll; skip if the search changed meanwhile.
        tipTimer = window.setTimeout(() => o.node.classList.contains('x-match') && showTip(o), reduceMotion ? 0 : 450);
      }
    } else {
      setStatus([{ strong: String(matches.length) }, ' ornaments match']);
      setUrlUser(null);
    }
  }

  // ---------------------------------------------------------------- setup

  function wireOrnament(o) {
    const g = o.node;
    g.querySelector('title')?.remove(); // our card replaces the native tooltip
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'link');
    g.setAttribute('aria-label', o.message ? `@${o.user}: ${o.message}` : `@${o.user}`);

    g.addEventListener('pointerenter', (e) => {
      lastPointer = e.pointerType;
      if (e.pointerType === 'mouse') showTip(o);
    });
    g.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') hideTip();
    });
    g.addEventListener('pointerdown', (e) => {
      lastPointer = e.pointerType;
    });
    // A tap focuses the ornament before the click; let the click decide what a tap does.
    g.addEventListener('focus', () => {
      if (lastPointer !== 'touch') showTip(o);
    });
    g.addEventListener('blur', hideTip);
    g.addEventListener('click', (e) => {
      // On touch, the first tap shows the card and the second opens the profile.
      if (lastPointer === 'touch' && tipFor !== o) {
        e.preventDefault();
        showTip(o);
        return;
      }
      openProfile(o);
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openProfile(o);
      }
    });
  }

  function renderPeople() {
    const list = [...ornaments.values()].sort((a, b) => a.user.toLowerCase().localeCompare(b.user.toLowerCase()));
    els.people.replaceChildren(
      ...list.map((o) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.user = o.user;
        b.setAttribute('aria-pressed', 'false');
        b.append(makeAvatar(o.user, 22, ''), document.createTextNode(`${o.emoji} @${o.user}`));
        b.addEventListener('click', () => {
          els.q.value = o.user;
          search(o.user, { focus: true });
        });
        li.append(b);
        return li;
      }),
    );
    els.usernames.replaceChildren(
      ...list.map((o) => {
        const opt = document.createElement('option');
        opt.value = o.user;
        return opt;
      }),
    );
    const n = list.length;
    els.count.textContent = n
      ? `${n} ornament${n === 1 ? '' : 's'} hung by ${n} developer${n === 1 ? '' : 's'}`
      : 'The tree is still bare. Be the first!';
  }

  /**
   * Defence in depth: the generator escapes all user text and never emits active content,
   * but if it ever did, nothing in the SVG could run script or link away from the page.
   */
  function sanitize(root) {
    root.querySelectorAll('script, foreignObject, iframe, embed, object, a, image, use').forEach((n) => {
      if (n.localName === 'use' && /^#/.test(n.getAttribute('href') || n.getAttribute('xlink:href') || '#')) return;
      n.remove();
    });
    for (const el of [root, ...root.querySelectorAll('*')]) {
      for (const { name } of [...el.attributes]) {
        if (/^on/i.test(name) || (/(^|:)href$/i.test(name) && !/^#/.test(el.getAttribute(name)))) el.removeAttribute(name);
      }
    }
  }

  async function load() {
    try {
      const res = await fetch('tree-pixel.svg', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
      const root = doc.documentElement;
      if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('not an SVG');
      sanitize(root);
      root.removeAttribute('width');
      root.removeAttribute('height');
      svg = document.importNode(root, true);
      els.tree.replaceChildren(svg);
      els.tree.removeAttribute('aria-busy');
    } catch (err) {
      els.tree.removeAttribute('aria-busy');
      const img = document.createElement('img');
      img.src = 'tree-pixel.svg';
      img.alt = 'The community Christmas tree';
      els.tree.replaceChildren(img);
      els.status.textContent = 'The interactive tree could not load; showing the picture instead.';
      return;
    }

    for (const node of svg.querySelectorAll('g.orn[data-user]')) {
      const o = {
        user: node.getAttribute('data-user'),
        emoji: node.getAttribute('data-emoji') || '🎄',
        message: node.getAttribute('data-message') || '',
        node,
      };
      ornaments.set(o.user.toLowerCase(), o);
      wireOrnament(o);
    }
    renderPeople();

    const initial = new URL(window.location.href).searchParams.get('u');
    if (initial) {
      els.q.value = initial;
      search(initial, { focus: true });
    }
  }

  els.q.addEventListener('input', () => search(els.q.value));
  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const first = matchUsers(els.q.value, [...ornaments.values()].map((o) => o.user))[0];
    if (first) {
      els.q.value = first;
      search(first, { focus: true });
    }
  });
  els.q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      els.q.value = '';
      search('');
    }
  });
  els.share.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      els.share.textContent = 'Copied!';
    } catch {
      els.share.textContent = 'Copy failed';
    }
    window.setTimeout(() => (els.share.textContent = 'Copy link'), 1600);
  });
  // The card is position: fixed, so follow the ornament while the page scrolls or resizes.
  let raf = 0;
  const follow = () => {
    if (tipFor && !raf) raf = window.requestAnimationFrame(() => ((raf = 0), placeTip()));
  };
  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', follow);
  document.addEventListener('keydown', () => {
    lastPointer = 'keyboard';
  });
  document.addEventListener('pointerdown', (e) => {
    if (tipFor && !tipFor.node.contains(e.target)) hideTip();
  });

  load();
})();
