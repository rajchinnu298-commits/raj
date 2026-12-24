{
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KEY = 'thought-map-v1';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const { KINDS } = Engine;
  const MOODS = ['', 'Very low', 'Low', 'Okay', 'Good', 'Great'];
  const COLOURS = { Work: '#2340d9', Health: '#12785a', Money: '#8f5a00', People: '#c2275f', Learning: '#7a3fc4', Self: '#b83e18', Home: '#4e6472', Creative: '#00717f', Other: '#62647a' };
  const colour = (th) => Object.hasOwn(store.col, th) ? store.col[th] : Object.hasOwn(COLOURS, th) ? COLOURS[th] : Object.values(COLOURS)[[...th].reduce((n, c) => n + c.codePointAt(0), 0) % 8];
  const pad = (n) => String(n).padStart(2, '0');
  const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const thisYear = (d) => d.getFullYear() === new Date().getFullYear();
  const day = (at) => { const d = new Date(at); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(thisYear(d) ? {} : { year: 'numeric' }) }); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  /* ---------- stored state ---------- */
  function samples() {
    const rows = [
      [27, 8, 2, 'Worried that my job is going nowhere'], [25, 21, 3, 'Should I ask my manager about a promotion?'],
      [24, 22, 2, 'I keep going to sleep too late and wake up tired'], [21, 21, 4, 'Maybe I could study design in the evenings'],
      [19, 20, 2, 'Worried a design course costs too much money'], [18, 21, 3, 'How much can I save each month for the course?'],
      [15, 9, 4, 'I decided to put 100 aside for the design course every month'], [13, 22, 2, 'Anxious about the talk with my manager'],
      [12, 19, 5, 'Went for a long walk with my sister, felt calm'], [10, 21, 3, 'What if my manager says no to the promotion?'],
      [8, 22, 2, 'Why do I sleep badly before work meetings?'], [6, 20, 4, 'I realised I sleep better after an evening walk'],
      [4, 21, 4, 'I want to show a design portfolio by spring'], [2, 21, 2, 'Afraid I am behind on work before the manager meeting'],
    ];
    return rows.map(([ago, h, mood, text], i) => {
      const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(h, (i * 17) % 60);
      return { id: 'sample' + i, text, at: local(d), mood, links: [], unlinks: [], sample: true };
    });
  }
  let store = { thoughts: [], pos: {}, ...Engine.parseExtras() }, canSave = true;
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { canSave = false; }
    if (raw === null) { store.thoughts = samples(); return; }
    try {
      store.thoughts = Engine.parseBackup(raw);
      const d = JSON.parse(raw), p = d.pos || {};
      store = { ...store, pos: {}, ...Engine.parseExtras(d) };
      for (const k of Object.keys(p)) if (isFinite(p[k]?.x) && isFinite(p[k]?.y)) store.pos[k] = { x: p[k].x, y: p[k].y };
    } catch {
      // Keep the unreadable copy rather than overwriting it.
      try { localStorage.setItem(KEY + '-damaged', raw); } catch { /* nothing more to do */ }
      setTimeout(() => toast('Saved thoughts could not be read. A copy was kept.'));
    }
  }
  function save() {
    const text = JSON.stringify(store);
    if (saved !== null && text !== saved) { past.push(saved); if (past.length > 60) past.shift(); future = []; }
    saved = text; steps();
    try { localStorage.setItem(KEY, text); canSave = true; }
    catch { canSave = false; toast('Could not save on this device. Export a backup from the Journal tab.'); }
  }
  /* Every saved change can be taken back, and brought back again. */
  let past = [], future = [], saved = null;
  const steps = () => { $('undo').disabled = !past.length; $('redo').disabled = !future.length; };
  function step(from, to) {
    if (!from.length) return;
    to.push(saved); saved = from.pop(); store = JSON.parse(saved);
    for (const k in pos) if (pos[k].fixed && !store.pos[k]) delete pos[k];
    $('toast').hidden = true; save(); refresh();
  }
  $('undo').onclick = () => step(past, future); $('redo').onclick = () => step(future, past);
  let undo = null, timer;
  function toast(text, onUndo) {
    $('toast').firstElementChild.textContent = text; $('toast').hidden = false;
    undo = onUndo || null; $('toast').lastElementChild.hidden = !onUndo;
    clearTimeout(timer); timer = setTimeout(() => { $('toast').hidden = true; }, 7000);
  }
  $('toast').lastElementChild.onclick = () => { $('toast').hidden = true; undo?.(); };
  /** Runs a destructive change and offers to take it back. */
  function undoable(text, change) {
    const before = JSON.stringify(store), wasSel = sel;
    change(); commit();
    toast(text, () => { store = JSON.parse(before); sel = wasSel; commit(); fit(); });
  }

  let model, tree = new Map(), pick = null, sel = null, tab = 'next', marked = null, upTo = Infinity, linkTo = null;
  const raw = (id) => store.thoughts.find((t) => t.id === id);
  function commit() { save(); refresh(); }
  function refresh() {
    model = Engine.analyse(store.thoughts);
    if (!model.byId.has(sel)) sel = model.list.at(-1)?.id ?? null;
    // Branches on the map: every theme in use, plus branches made by hand that are still empty.
    tree = new Map(model.themes); for (const b of store.branches) if (!tree.has(b)) tree.set(b, []);
    if (!exists(pick)) pick = sel;
    if (linkTo && !model.byId.has(linkTo)) setLink(null);
    $('banner').hidden = !store.thoughts.some((t) => t.sample);
    const own = [...tree.keys()].filter((t) => !Engine.THEMES.includes(t));
    $('themes').innerHTML = [...Engine.THEMES, ...own].map((t) => `<option value="${esc(t)}">`).join('');
    $('empty').hidden = tree.size > 0;
    $('time').max = Math.max(1, model.list.length); $('time').value = Math.min(upTo, model.list.length);
    layout(); draw(); panel();
  }

  /* ---------- map layout ---------- */
  let pos = {};
  const size = (k) => k === 'me' ? [100, 100] : k.startsWith('hub:') ? [Math.max(130, 56 + k.length * 9), 62] : [186, 92];
  function layout() {
    const old = pos, names = [...tree.keys()]; pos = { me: { x: 0, y: 0, fixed: true } };
    const put = (k, x, y) => { const s = store.pos[k]; pos[k] = s ? { ...s, fixed: true } : old[k] ? { x: old[k].x, y: old[k].y } : { x, y }; };
    names.forEach((n, i) => {
      const a = i / names.length * 2 * Math.PI - 1;
      put('hub:' + n, Math.cos(a) * 270, Math.sin(a) * 190);
      const seq = tree.get(n), tops = seq.filter((t) => !t.parent);
      tops.forEach((t, j) => { const b = a + (j - (tops.length - 1) / 2) * .6; put(t.id, Math.cos(a) * 270 + Math.cos(b) * 210, Math.sin(a) * 190 + Math.sin(b) * 150); });
      // Sub-thoughts start further out than the thought they belong to
      const grow = (p, from) => seq.filter((t) => t.parent === p).forEach((t, j, kids) => {
        const o = pos[p], b = Math.atan2(o.y - from.y, o.x - from.x) + (j - (kids.length - 1) / 2) * .6;
        put(t.id, o.x + Math.cos(b) * 210, o.y + Math.sin(b) * 130); grow(t.id, o);
      });
      for (const t of tops) grow(t.id, pos['hub:' + n]);
    });
    const keys = Object.keys(pos), springs = [];
    for (const [n, seq] of tree) { springs.push(['me', 'hub:' + n, 200, .03]); for (const t of seq) springs.push([t.parent || 'hub:' + n, t.id, 150, .05]); }
    for (const l of model.links) springs.push([l.a, l.b, 220, .008]);
    const shift = (p, x, y) => { if (!p.fixed) { p.x += x; p.y += y; } };
    const rounds = keys.length > 150 ? 80 : 300;
    for (let r = 0; r < rounds; r++) {
      for (const [a, b, len, k] of springs) {
        const p = pos[a], q = pos[b], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - len) / d * k;
        shift(p, dx * f, dy * f); shift(q, -dx * f, -dy * f);
      }
      for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
        const p = pos[keys[i]], q = pos[keys[j]], [w1, h1] = size(keys[i]), [w2, h2] = size(keys[j]);
        const dx = q.x - p.x || .1, dy = q.y - p.y || .1, ox = (w1 + w2) / 2 - Math.abs(dx), oy = (h1 + h2) / 2 - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        const share = p.fixed || q.fixed ? 1 : .5; // part along the shorter way out
        if (ox < oy) { const m = ox * share * Math.sign(dx); shift(p, -m, 0); shift(q, m, 0); }
        else { const m = oy * share * Math.sign(dy); shift(p, 0, -m); shift(q, 0, m); }
      }
    }
  }
  function ghostSpot(id) {
    const p = pos[id]; let best = null;
    for (const r of [1, 1.4, 1.9]) for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, x = p.x + Math.cos(a) * 200 * r, y = p.y + Math.sin(a) * 110 * r;
      let hit = r * 200; // prefer the nearest clear place
      for (const k in pos) { const [w, h] = size(k); const ox = (w + 186) / 2 - Math.abs(pos[k].x - x), oy = (h + 92) / 2 - Math.abs(pos[k].y - y); if (ox > 0 && oy > 0) hit += ox * oy; }
      if (!best || hit < best.hit) best = { x, y, hit };
    }
    return best;
  }
  const shownList = () => model.list.slice(0, upTo);
  let ghost = null;
  function draw() {
    const shown = new Set(shownList().map((t) => t.id)), q = $('search').value.trim().toLowerCase();
    const lit = (t) => (!marked || marked.has(t.id)) && (!q || `${t.text} ${t.theme} ${KINDS[t.kind]}`.toLowerCase().includes(q));
    const sameAsNow = upTo >= model.list.length, hubs = [...tree].filter(([, s]) => s.length ? s.some((t) => shown.has(t.id)) : sameAsNow);
    const focused = document.activeElement?.closest?.('.node')?.dataset.k;
    const pred = shown.has(sel) ? Engine.predict(model, sel) : null;
    ghost = pred && sameAsNow ? { ...pred.next[0], ...ghostSpot(sel) } : null;
    const at = (k) => `left:${pos[k].x}px;top:${pos[k].y}px`;
    const on = (k) => k === pick ? ' pick' : '';
    $('nodes').innerHTML = tree.size ? `<button class="node me${store.me.length > 9 ? ' long' : ''}${on('me')}" data-k="me" style="${at('me')}">${esc(store.me)}</button>` +
      hubs.map(([n, s]) => `<button class="node hub ${s.length ? '' : 'empty'} ${(s.length ? s.some((t) => shown.has(t.id) && lit(t)) : !marked && !q) || pick === 'hub:' + n ? '' : 'dim'}${on('hub:' + n)}" data-k="${esc('hub:' + n)}" style="--c:${colour(n)};${at('hub:' + n)}">${esc(n)}</button>`).join('') +
      shownList().map((t) => `<button class="node t${on(t.id)} ${t.id === sel ? 'sel' : ''} ${lit(t) ? '' : 'dim'}" data-k="${esc(t.id)}" style="--c:${colour(t.theme)};${at(t.id)}"><b>${esc(t.text)}</b><small>${day(t.at)}, ${KINDS[t.kind].toLowerCase()}</small></button>`).join('') +
      (ghost ? `<button class="node t ghost" data-k="ghost" style="left:${ghost.x}px;top:${ghost.y}px"><b>${esc(ghost.text)}</b><small>Likely next, ${Math.round(ghost.p * 100)}%</small></button>` : '') : '';
    if (focused) $('nodes').querySelector(`[data-k="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    edges(shown, lit); bar();
  }
  function edges(shown, lit) {
    const curve = (a, b, bend) => { const mx = (a.x + b.x) / 2 - (b.y - a.y) * bend, my = (a.y + b.y) / 2 + (b.x - a.x) * bend; return `M${a.x} ${a.y}Q${mx} ${my} ${b.x} ${b.y}`; };
    let s = '';
    for (const [n, seq] of tree) {
      const vis = seq.filter((t) => shown.has(t.id)); if (seq.length ? !vis.length : upTo < model.list.length) continue;
      s += `<path class="${vis.some(lit) || !seq.length ? '' : 'dim'}" d="${curve(pos.me, pos['hub:' + n], .08)}" style="stroke:${colour(n)};stroke-width:4"/>`;
      for (const t of vis) s += `<path class="${lit(t) ? '' : 'dim'}" d="${curve(pos[shown.has(t.parent) ? t.parent : 'hub:' + n], pos[t.id], .06)}" style="stroke:${colour(n)}"/>`;
    }
    for (const l of model.links) if (shown.has(l.a) && shown.has(l.b)) {
      s += `<path class="link ${l.a === sel || l.b === sel ? 'on' : ''} ${lit(model.byId.get(l.a)) && lit(model.byId.get(l.b)) ? '' : 'dim'}" d="${curve(pos[l.a], pos[l.b], .15)}"/>`;
    }
    if (ghost) s += `<path class="guess" d="${curve(pos[sel], ghost, .1)}"/>`;
    $('edges').innerHTML = s;
    const n = shown.size, last = shownList().at(-1);
    $('timelabel').textContent = last ? `Up to ${day(last.at)} (${n} of ${model.list.length})` : 'No thoughts yet';
  }

  /* ---------- pan, zoom, drag ---------- */
  let view = { x: 0, y: 0, k: 1 };
  const place = () => { $('world').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; };
  function zoom(f, cx, cy) {
    const r = $('map').getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2;
    const k = Math.min(2.5, Math.max(.15, view.k * f));
    view = { k, x: cx - (cx - view.x) * k / view.k, y: cy - (cy - view.y) * k / view.k }; place();
  }
  function fit() {
    const r = $('map').getBoundingClientRect(), ps = Object.entries(pos).concat(ghost ? [['ghost', ghost]] : []); if (!r.width || !ps.length) return;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [key, p] of ps) { const [w, h] = size(key); a = Math.min(a, p.x - w / 2); c = Math.max(c, p.x + w / 2); b = Math.min(b, p.y - h / 2); d = Math.max(d, p.y + h / 2); }
    // On a small screen stay readable and centre on the selected thought instead of shrinking everything.
    const whole = Math.min(1.2, (r.width - 24) / (c - a), (r.height - 184) / (d - b)), k = r.width < 600 ? Math.max(.62, whole) : whole;
    const mid = k > whole && pos[sel] ? pos[sel] : { x: (a + c) / 2, y: (b + d) / 2 };
    view = { k, x: r.width / 2 - mid.x * k, y: r.height / 2 - 24 - mid.y * k }; place();
  }
  /** Brings a box into view without changing the zoom. */
  function reveal(key) {
    const p = pos[key], r = $('map').getBoundingClientRect(); if (!p || !r.width) return;
    const [w, h] = size(key).map((n) => n / 2 * view.k), x = p.x * view.k + view.x, y = p.y * view.k + view.y;
    view.x += Math.max(0, 14 + w - x) || Math.min(0, r.width - 14 - w - x); view.y += Math.max(0, 66 + h - y) || Math.min(0, r.height - 118 - h - y); place();
  }
  const touches = new Map(); let drag = null;
  $('map').addEventListener('pointerdown', (e) => {
    if (e.button) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const key = e.target.closest('.node')?.dataset.k;
    drag = touches.size === 1 ? { key: key && key !== 'me' && key !== 'ghost' ? key : null, moved: 0 } : null;
  });
  addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (touches.size === 2) {
      const o = [...touches].find(([id]) => id !== e.pointerId)[1], r = $('map').getBoundingClientRect();
      zoom((Math.hypot(e.clientX - o.x, e.clientY - o.y) || 1) / (Math.hypot(p.x - o.x, p.y - o.y) || 1), (e.clientX + o.x) / 2 - r.left, (e.clientY + o.y) / 2 - r.top);
    } else if (drag) {
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved <= 6) { p.x = e.clientX; p.y = e.clientY; return; }
      if (drag.key) {
        const q = pos[drag.key]; q.x += dx / view.k; q.y += dy / view.k; q.fixed = true; store.pos[drag.key] = { x: q.x, y: q.y };
        const el = $('nodes').querySelector(`[data-k="${CSS.escape(drag.key)}"]`); el.style.left = q.x + 'px'; el.style.top = q.y + 'px';
        edges(new Set(shownList().map((t) => t.id)), () => true);
      } else { view.x += dx; view.y += dy; place(); }
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  let swallow = false;
  const up = (e) => {
    if (!touches.delete(e.pointerId)) return;
    swallow = !drag || drag.moved > 6;
    if (drag?.key && drag.moved > 6) { save(); setTimeout(draw); }
    if (!touches.size) drag = null;
    setTimeout(() => { swallow = false; });
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  let lastTap = {};
  const choose = (key) => { if (model.byId.has(key)) select(key); else { pick = key; marked = null; draw(); } };
  $('map').addEventListener('click', (e) => {
    let key = e.target.closest('.node')?.dataset.k;
    if (swallow || !key) return;
    // Two quick taps on the same box open its text, even if the suggestion has just appeared under the finger
    const quick = e.timeStamp - lastTap.at < 400;
    if (quick && key === 'ghost') key = lastTap.key;
    if (quick && lastTap.key === key) { lastTap = {}; choose(key); return ACT.edit(); }
    lastTap = key === 'ghost' ? {} : { key, at: e.timeStamp };
    if (key === 'ghost') start(ghost.kind, ghost.text, sel);
    else if (key.startsWith('hub:')) { const ids = tree.get(key.slice(4)).map((t) => t.id), again = pick === key && marked; pick = key; mark(again || !ids.length ? null : ids); }
    else choose(key);
  });
  $('map').addEventListener('wheel', (e) => { e.preventDefault(); const r = $('map').getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  $('zin').onclick = () => zoom(1.25); $('zout').onclick = () => zoom(.8);
  $('fit').onclick = () => { mark(null); fit(); };
  $('search').oninput = draw;
  $('time').oninput = (e) => { upTo = +e.target.value >= model.list.length ? Infinity : +e.target.value; draw(); };
  let lastW = 0; const ro = new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - lastW) > 4) { lastW = e.contentRect.width; fit(); } }); ro.observe($('map'));

  function mark(ids) { marked = ids ? new Set(ids) : null; draw(); }
  function select(id) {
    sel = pick = id; tab = 'next'; marked = null;
    if (model.list.findIndex((t) => t.id === id) >= upTo) { upTo = Infinity; $('time').value = $('time').max; }
    draw(); panel(); $('panel').scrollTop = 0;
  }

  /* ---------- editing on the map ---------- */
  const isHub = (k) => typeof k === 'string' && k.startsWith('hub:');
  function exists(k) { return k === 'me' ? tree.size > 0 : isHub(k) ? tree.has(k.slice(4)) : model.byId.has(k); }
  const short = (s) => s.length > 60 ? s.slice(0, 58) + '…' : s;
  const children = (id) => model.list.filter((t) => t.parent === id);
  const under = (id) => [id, ...children(id).flatMap((t) => under(t.id))];
  function bar() {
    const t = model.byId.get(pick), hub = isHub(pick), key = [pick, tree.size, hub].join();
    if ($('bar').dataset.for === key) return; $('bar').dataset.for = key;
    const b = (k, name, go) => `<button data-do="${k}"${go ? ' class="go"' : ''}>${name}</button>`;
    $('bar').innerHTML = !tree.size ? b('branch', '+ Branch', 1) + b('thought', '+ Thought')
      : b('edit', 'Edit', 1) + (t ? b('sub', '+ Sub-thought') : pick === 'me' || hub ? b('thought', '+ Thought') : '') + (pick === 'me' ? '' : b('del', 'Delete')) + b('branch', '+ Branch');
    $('bar').setAttribute('aria-label', 'Edit ' + (t ? short(t.text) : hub ? pick.slice(4) : 'the map'));
  }
  $('bar').onclick = (e) => { const k = e.target.closest('button')?.dataset.do; if (k) ACT[k](); };

  /** One small window for all questions. ok and other return a message to stay open, or nothing to close. */
  let answer = {};
  function ask(o) {
    answer = o; const on = (id, v) => { $(id).hidden = v === undefined; };
    $('ask-title').textContent = o.title; $('ask-note').textContent = o.note || ''; $('ask-warn').textContent = '';
    on('ask-l1', o.text); on('ask-l2', o.name); on('ask-l3', o.branches); on('ask-other', o.otherName);
    $('ask-text').value = o.text ?? ''; $('ask-name').value = o.name ?? ''; $('ask-name').maxLength = o.max || 24;
    $('ask-l1').firstElementChild.textContent = 'Text'; $('ask-l2').firstElementChild.textContent = 'Name';
    $('ask-branch').innerHTML = (o.branches || []).map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join(''); if (o.branches) $('ask-branch').value = o.branch;
    $('ask-ok').textContent = o.okName || 'Save'; $('ask-other').textContent = o.otherName || '';
    $('ask').showModal();
    const field = o.text !== undefined ? $('ask-text') : o.name !== undefined ? $('ask-name') : $('ask-no');
    field.focus(); field.select?.();
  }
  const reply = (fn) => { const w = fn({ text: $('ask-text').value.trim(), name: $('ask-name').value.replace(/\s+/g, ' ').trim(), branch: $('ask-branch').value }); if (w) $('ask-warn').textContent = w; else $('ask').close(); };
  $('ask').firstElementChild.onsubmit = (e) => { e.preventDefault(); reply(answer.ok); };
  $('ask-other').onclick = () => reply(answer.other); $('ask-no').onclick = () => $('ask').close();
  $('ask-text').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('ask-ok').click(); } };

  const sameName = (n) => [...tree.keys()].find((x) => x.toLowerCase() === n.toLowerCase());
  const branchList = () => [...tree.keys()].map((n) => [n, n]);
  /** Removes thoughts. Sub-thoughts that stay move up to the nearest thought or branch that is left. */
  function cut(ids) {
    for (const t of store.thoughts) if (!ids.has(t.id) && ids.has(model.byId.get(t.id).parent)) {
      let p = t.parent; while (p && ids.has(p)) p = model.byId.get(p).parent;
      if (p) t.parent = p; else { delete t.parent; t.theme = model.byId.get(t.id).theme; }
    }
    store.thoughts = store.thoughts.filter((t) => !ids.has(t.id));
    for (const id of ids) delete store.pos[id];
    for (const t of store.thoughts) { t.links = t.links.filter((x) => !ids.has(x)); t.unlinks = t.unlinks.filter((x) => !ids.has(x)); }
  }
  function insert(text, more) {
    const t = { id: uid(), text, at: local(new Date()), mood: null, links: [], unlinks: [], ...more };
    if (!t.theme && !t.parent) branchFor(t);
    store.thoughts.push(t); sel = pick = t.id; tab = 'next'; marked = null; upTo = Infinity; $('search').value = '';
    commit(); reveal(t.id);
  }
  /** Automatic branches that were renamed keep collecting their thoughts under the new name. */
  function branchFor(t) { const g = Engine.guessTheme(t.text); if (Object.hasOwn(store.alias, g)) t.theme = store.alias[g]; }
  function setTheme(t, name) { t.theme = name; delete t.parent; }
  function renameBranch(old, name) {
    const joins = name !== old && tree.has(name), c = colour(old);
    for (const t of model.themes.get(old) || []) if (!t.parent) raw(t.id).theme = name;
    store.branches = [...new Set(store.branches.map((b) => b === old ? name : b).concat(name))];
    for (const k in store.alias) if (store.alias[k] === old) store.alias[k] = name;
    if (Engine.THEMES.includes(old)) store.alias[old] = name;
    delete store.alias[name]; delete store.col[old];
    if (!joins) { store.col[name] = c; for (const p of [store.pos, pos]) if (p['hub:' + old]) p['hub:' + name] = p['hub:' + old]; }
    delete store.pos['hub:' + old]; pick = 'hub:' + name; marked = null;
  }
  function dropBranch(name) {
    store.branches = store.branches.filter((b) => b !== name); delete store.pos['hub:' + name]; delete store.col[name];
    for (const k in store.alias) if (store.alias[k] === name) delete store.alias[k];
    pick = 'me'; marked = null;
  }
  function removeThought(id) {
    const t = model.byId.get(id), all = under(id), n = all.length - 1, next = t.parent || 'hub:' + t.theme;
    const go = (ids, text) => undoable(text, () => { cut(new Set(ids)); pick = next; if (model.byId.has(next)) sel = next; });
    if (!n) return go([id], 'Thought deleted');
    ask({
      title: `Delete “${short(t.text)}”?`, note: `It has ${plural(n, 'sub-thought')} under it.`,
      okName: `Delete with ${plural(n, 'sub-thought')}`, ok: () => { go(all, `${plural(n + 1, 'thought')} deleted`); },
      otherName: 'Delete only this one', other: () => { go([id], 'Thought deleted. Its sub-thoughts were kept'); },
    });
  }
  const ACT = {
    edit() {
      if (pick === 'me') return ask({ title: 'Edit the centre', name: store.me, max: 20, ok: ({ name }) => { if (!name) return 'Write a name first.'; store.me = name; commit(); } });
      if (isHub(pick)) {
        const old = pick.slice(4); let agreed = '';
        return ask({ title: 'Rename branch', name: old, ok: ({ name }) => {
          if (!name) return 'Write a name first.';
          const twin = sameName(name); if (twin && twin !== old) { if (agreed !== twin) { agreed = twin; return `There is already a branch “${twin}”. Press Save again to join the two.`; } name = twin; }
          if (name !== old) { renameBranch(old, name); commit(); reveal(pick); }
        } });
      }
      const t = model.byId.get(pick); if (!t) return;
      const up = t.parent && model.byId.get(t.parent), was = up ? '' : t.theme;
      ask({ title: 'Edit thought', text: t.text, branches: [...(up ? [['', `Under “${short(up.text)}”`]] : []), ...branchList()], branch: was, ok: ({ text, branch }) => {
        if (!text) return 'Write something first, or cancel and use Delete.';
        const r = raw(t.id); if (text !== r.text || branch !== was) delete r.sample;
        r.text = text;
        // Changing words must not make the thought jump to another branch
        if (branch !== was) setTheme(r, branch); else if (!up && !r.theme && Engine.guessTheme(text) !== t.theme) r.theme = t.theme;
        commit(); reveal(t.id);
      } });
    },
    sub() {
      const t = model.byId.get(pick);
      ask({ title: 'New sub-thought', note: `Under “${short(t.text)}”`, text: '', okName: 'Add', ok: ({ text }) => { if (!text) return 'Write something first.'; insert(text, { parent: t.id }); } });
    },
    thought() {
      const own = isHub(pick) && tree.has(pick.slice(4));
      ask({ title: 'New thought', text: '', branches: [['', 'Automatic'], ...branchList()], branch: own ? pick.slice(4) : '', okName: 'Add', ok: ({ text, branch }) => { if (!text) return 'Write something first.'; insert(text, branch ? { theme: branch } : {}); } });
    },
    branch() {
      ask({ title: 'New branch', name: '', okName: 'Add', ok: ({ name }) => {
        if (!name) return 'Write a name first.';
        const twin = sameName(name); if (twin) return `There is already a branch “${twin}”.`;
        // A colour of its own, as far as there are enough
        const used = [...tree.keys()].map(colour), free = Object.values(COLOURS).slice(0, 8).map((c) => [used.filter((u) => u === c).length, c]).sort((a, b) => a[0] - b[0]);
        if (!Object.hasOwn(COLOURS, name)) store.col[name] = free[0][1];
        store.branches.push(name); delete store.alias[name]; pick = 'hub:' + name; marked = null; upTo = Infinity; $('search').value = '';
        commit(); reveal(pick);
      } });
    },
    del() {
      if (!isHub(pick)) return model.byId.has(pick) ? removeThought(pick) : undefined;
      const name = pick.slice(4), list = tree.get(name), n = plural(list.length, 'thought');
      if (!list.length) return undoable('Branch deleted', () => dropBranch(name));
      ask({
        title: `Delete the branch “${name}”?`, note: `It holds ${n}.`,
        okName: `Delete with ${n}`, ok: () => { undoable(`Branch and ${n} deleted`, () => { cut(new Set(list.map((t) => t.id))); dropBranch(name); }); },
        ...(name === 'Other' ? {} : { otherName: 'Keep the thoughts, move them to Other', other: () => { undoable('Branch deleted. Its thoughts are under Other', () => { for (const t of list) if (!t.parent) setTheme(raw(t.id), 'Other'); dropBranch(name); }); } }),
      });
    },
  };
  addEventListener('keydown', (e) => {
    if ($('ask').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (c && (k === 'z' || k === 'y')) { e.preventDefault(); (k === 'y' || e.shiftKey ? $('redo') : $('undo')).click(); }
    else if (e.target.closest?.('.node') && (k === 'delete' || k === 'f2')) { const key = e.target.closest('.node').dataset.k; if (key === 'ghost') return; e.preventDefault(); choose(key); ACT[k === 'f2' ? 'edit' : 'del'](); }
  });

  /* ---------- adding ---------- */
  const kinds = (auto) => `<option value="">${auto}</option>` + Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  const moods = '<option value="">Not set</option>' + MOODS.slice(1).map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  $('kind').innerHTML = kinds('Automatic'); $('mood').innerHTML = moods;
  let dated = false; // true once the person picks a date themselves
  const now = () => { if (!dated) $('at').value = local(new Date()); };
  $('at').oninput = () => { dated = true; }; setInterval(now, 20000); now();
  function setLink(id) {
    linkTo = id; $('linkto').hidden = !id;
    if (id) $('linkto').firstElementChild.textContent = `Will link to “${model.byId.get(id).text.slice(0, 60)}”.`;
  }
  $('unlinkto').onclick = () => setLink(null);
  function start(kind, text, id) {
    $('text').placeholder = text; $('kind').value = kind; setLink(id);
    scrollTo({ top: 0 }); $('text').focus();
  }
  $('add').onsubmit = (e) => {
    e.preventDefault();
    const text = $('text').value.trim(); if (!text) { $('text').value = ''; return $('text').reportValidity(); }
    now();
    const t = { id: uid(), text, at: $('at').value.slice(0, 16), mood: +$('mood').value || null, links: linkTo ? [linkTo] : [], unlinks: [] };
    if ($('kind').value) t.kind = $('kind').value;
    if ($('theme').value.trim()) t.theme = $('theme').value.trim(); else branchFor(t);
    store.thoughts.push(t);
    dated = false; setLink(null); $('add').reset(); $('text').placeholder = 'What is on your mind?'; now();
    sel = pick = t.id; tab = 'next'; marked = null; upTo = Infinity; $('search').value = '';
    commit(); fit();
    if (matchMedia('(max-width:760px)').matches) { $('text').blur(); $('mapwrap').scrollIntoView(); }
  };
  $('text').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('add').requestSubmit(); };
  $('clearsample').onclick = () => undoable('Examples removed', () => { cut(new Set(store.thoughts.filter((t) => t.sample).map((t) => t.id))); store.pos = {}; pos = {}; });

  /* ---------- side panel ---------- */
  const link = (t) => `<button class="text" data-go="${esc(t.id)}">${esc(t.text)}</button>`;
  function nextView() {
    const t = model.byId.get(sel);
    if (!t) return '<h2>Next steps</h2><p class="soft">Add a thought to see what it links to and what is likely to come next.</p>';
    const p = Engine.predict(model, sel), c = Engine.clarity(model, sel);
    let h = `<h2>${esc(t.text)}</h2><p class="soft">Entered for ${new Date(t.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>`;
    if (!p) h += '<div class="care"><p>This sounds really hard, and it matters more than a map. Please talk to someone now: a person you trust, a doctor, or a local crisis line. If you might be in danger, call your local emergency number.</p></div>';
    else {
      h += `<h3>Likely next thoughts</h3>${p.next.map((n) => `<button class="guess" data-kind="${n.kind}" data-text="${esc(n.text)}"><span><em style="font-style:normal">${KINDS[n.kind]}</em>${Math.round(n.p * 100)}%</span>${esc(n.text)}<i style="width:${n.p * 100}%"></i></button>`).join('')}
        <p class="soft">${p.basedOn ? `Learned from what followed ${p.basedOn} earlier ${KINDS[t.kind].toLowerCase()} ${p.basedOn === 1 ? 'entry' : 'entries'} on the same theme${p.basedOn < 5 ? ', plus a general pattern until there are more' : ''}.` : 'Based on a general pattern. It adapts as you add thoughts.'}
        ${p.due ? (p.due > new Date() ? `Next ${esc(t.theme)} thought is likely around ${day(p.due)}.` : `You usually return to ${esc(t.theme)} about every ${plural(Math.max(1, Math.round(p.gapDays)), 'day')}, so one could come any time.`) : ''}
        ${p.leadsTo ? `${esc(t.theme)} thoughts often lead you to ${esc(p.leadsTo.theme)} (${p.leadsTo.seen} of ${p.leadsTo.of} times).` : ''}</p>
        <h3>Steps to clarity: ${c.done} of ${c.steps.length} done</h3><ol class="steps">${c.steps.map((s) => `<li class="${s.by ? 'done' : s === c.next ? 'now' : ''}"><strong>${s.title}</strong><br>${s.by ? link(s.by) : `<span class="soft">${esc(s.prompt)}</span>`}${s === c.next ? `<br><button data-kind="${s.write}" data-text="${esc(s.prompt)}">Write this step</button>` : ''}</li>`).join('')}</ol>
        ${c.next ? '' : '<p>Every step is covered. This thought has a clear path.</p>'}`;
    }
    const kids = children(sel), up = t.parent && model.byId.get(t.parent);
    h += `<h3>Sub-thoughts</h3>${up ? `<p class="soft">This sits under ${link(up)}</p>` : ''}<div class="${kids.length ? 'sub' : ''}">${kids.map((k) => `<div class="row">${link(k)}</div>`).join('')}</div><div class="actions" style="margin-top:8px"><button data-sub>Add sub-thought</button></div>`;
    const near = model.near.get(sel), linked = new Set(near.map((n) => n.id));
    h += `<h3>Linked thoughts</h3>${near.map((n) => `<div class="row">${link(model.byId.get(n.id))}<button data-cut="${esc(n.id)}">Unlink</button></div>`).join('') || '<p class="soft">Nothing linked yet. Links appear when thoughts share key words.</p>'}
      <label class="soft" style="display:block;margin-top:10px">Link to another thought<select id="linkpick"><option value="">Choose a thought</option>${model.list.filter((x) => x.id !== sel && !linked.has(x.id)).reverse().map((x) => `<option value="${esc(x.id)}">${esc(x.text.slice(0, 70))}</option>`).join('')}</select></label>
      <h3>Edit this thought</h3><div class="edit">
      <label class="w">Thought<textarea id="e-text" rows="3" maxlength="500">${esc(t.text)}</textarea></label>
      <label class="w">Date of entry<input type="datetime-local" id="e-at" value="${t.at}"></label>
      <label>Kind<select id="e-kind">${kinds(`Automatic (${KINDS[Engine.guessKind(t.text)]})`)}</select></label>
      <label>Mood<select id="e-mood">${moods}</select></label>
      <label class="w">Theme<input id="e-theme" list="themes" maxlength="24" value="${t.autoTheme ? '' : esc(t.theme)}" placeholder="Automatic (${Engine.guessTheme(t.text)})"></label></div>
      <div class="actions"><button id="e-del">Delete thought</button></div>`;
    return h;
  }
  const bars = (rows) => { const m = Math.max(1, ...rows.map((r) => r[1])); return rows.map(([n, v, c]) => `<div class="bar"><span>${esc(n)}</span><i style="width:${v / m * 100}%;${c ? `--c:${c}` : ''}"></i><span>${v}</span></div>`).join(''); };
  function patternView() {
    const p = Engine.patterns(model);
    if (!model.list.length) return '<h2>Patterns of thought</h2><p class="soft">Patterns appear after a few entries.</p>';
    return `<h2>Patterns of thought</h2><p class="soft" style="margin-bottom:14px">From ${plural(model.list.length, 'thought')} since ${day(model.list[0].at)}.</p>
      ${p.insights.map((x, i) => `<div class="insight"><strong>${esc(x.title)}</strong><p class="soft">${esc(x.text)}</p><button data-show="${i}">Show on map</button></div>`).join('') || '<p>No strong pattern yet. Keep adding thoughts.</p>'}
      <h3>Themes</h3>${bars(p.themes.map((t) => [t.name, t.count, colour(t.name)]))}
      <h3>Kinds of thought</h3>${bars(Object.keys(KINDS).map((k) => [KINDS[k], p.kinds[k] || 0]))}
      <h3>Day of the week</h3>${bars([...p.days.slice(1), p.days[0]].map((d) => [d.name, d.count]))}
      <h3>Time of day</h3>${bars(Object.entries(p.parts))}`;
  }
  function journalView() {
    const days = new Map();
    for (const t of [...model.list].reverse()) { const k = new Date(t.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); days.set(k, [...(days.get(k) || []), t]); }
    return `<h2>Journal</h2>${[...days].map(([d, l]) => `<h3>${esc(d)}</h3>${l.map((t) => `<div class="row">${link(t)}<span class="soft">${KINDS[t.kind]}</span></div>`).join('')}`).join('') || '<p class="soft">Nothing written yet.</p>'}
      <div class="actions"><button id="export">Export backup</button><button id="import">Import backup</button>${Object.keys(store.pos).length ? '<button id="tidy">Tidy map</button>' : ''}</div>
      <p class="soft" style="margin-top:12px">Your thoughts are stored only on this device. Export a backup before clearing data or changing devices.</p>`;
  }
  function panel() {
    for (const k of ['next', 'patterns', 'journal']) $('t-' + k).setAttribute('aria-selected', String(k === tab));
    $('panel').setAttribute('aria-labelledby', 't-' + tab);
    $('panel').innerHTML = { next: nextView, patterns: patternView, journal: journalView }[tab]();
    if (tab === 'next' && sel) { const t = raw(sel); $('e-kind').value = t.kind || ''; $('e-mood').value = t.mood || ''; }
  }
  for (const k of ['next', 'patterns', 'journal']) $('t-' + k).onclick = () => { tab = k; panel(); $('panel').scrollTop = 0; };

  $('panel').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.go) { select(d.go); reveal(d.go); }
    else if (d.sub !== undefined) { pick = sel; draw(); ACT.sub(); }
    else if (d.kind) start(d.kind, d.text, sel);
    else if (d.show) { mark(Engine.patterns(model).insights[d.show].ids); if (matchMedia('(max-width:760px)').matches) $('mapwrap').scrollIntoView(); }
    else if (d.cut) undoable('Link removed', () => {
      const a = raw(sel), o = raw(d.cut);
      a.links = a.links.filter((x) => x !== o.id); o.links = o.links.filter((x) => x !== a.id); a.unlinks.push(o.id);
    });
    else if (b.id === 'e-del') removeThought(sel);
    else if (b.id === 'export') exportFile();
    else if (b.id === 'import') $('file').click();
    else if (b.id === 'tidy') undoable('Map tidied', () => { store.pos = {}; pos = {}; fit(); });
  });
  $('panel').addEventListener('change', (e) => {
    const t = raw(sel), v = e.target.value, id = e.target.id; if (!t) return;
    if (id === 'linkpick') { if (!v) return; const o = raw(v); t.unlinks = t.unlinks.filter((x) => x !== v); o.unlinks = o.unlinks.filter((x) => x !== sel); t.links.push(v); }
    else if (id === 'e-text') { if (v.trim()) t.text = v.trim(); }
    else if (id === 'e-at') { if (v) t.at = v.slice(0, 16); }
    else if (id === 'e-mood') t.mood = +v || null;
    else if (id === 'e-kind') { if (v) t.kind = v; else delete t.kind; }
    else if (id === 'e-theme') { if (v.trim()) setTheme(t, sameName(v.trim()) || v.trim()); else { delete t.theme; delete t.parent; branchFor(t); } }
    if (id !== 'linkpick') delete t.sample;
    // Let a click that caused this change land before the panel is rebuilt.
    setTimeout(() => { commit(); }, 150);
  });

  /* ---------- backup ---------- */
  function exportFile() {
    const name = `thought-map-${local(new Date()).slice(0, 10)}.json`, text = JSON.stringify(store, null, 2);
    if (window.AndroidApp) return window.AndroidApp.saveFile(name, text);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  window.onAndroidSave = (ok) => toast(ok ? 'Backup saved' : 'Backup was not saved');
  $('file').onchange = async () => {
    const f = $('file').files[0]; $('file').value = ''; if (!f) return;
    try {
      const text = await f.text(), got = Engine.parseBackup(text), more = Engine.parseExtras(JSON.parse(text));
      if (!got.length) return toast('That backup has no thoughts in it.');
      undoable(`${plural(got.length, 'thought')} imported`, () => {
        const all = new Map(store.thoughts.filter((t) => !t.sample).map((t) => [t.id, t])); for (const t of got) all.set(t.id, t);
        store.thoughts = [...all.values()];
        store.branches = [...new Set([...store.branches, ...more.branches])]; Object.assign(store.alias, more.alias); Object.assign(store.col, more.col);
        if (store.me === 'Me') store.me = more.me;
      }); fit();
    } catch (err) { toast(err.message); }
  };
  // Another open tab changed the map: follow it instead of overwriting it.
  addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { load(); saved = JSON.stringify(store); past = []; future = []; steps(); refresh(); } });

  load(); saved = JSON.stringify(store); steps(); refresh(); fit();
}
