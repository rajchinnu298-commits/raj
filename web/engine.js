/* Thought engine: linking, patterns and predictions. No DOM, no network.
   A thought: {id, text, at:'YYYY-MM-DDTHH:mm' (local), mood:1..5|null, kind?, theme?, links:[id], unlinks:[id]}
   kind/theme are only stored when the person overrides the automatic guess. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KINDS = {
    worry: 'Worry', question: 'Question', idea: 'Idea', goal: 'Goal',
    decision: 'Decision', action: 'Action', reflection: 'Reflection',
  };

  // First match wins, so the most specific wording comes first.
  const KIND_RULES = [
    ['decision', /\b(i('ve| have)? decided|i('ve| have)? chosen|i choose|i chose|decision|going with|settled on|i('m| am) not going to)\b/i],
    ['reflection', /\b(i (realis|realiz|learn|notic|remember)\w*|looking back|turns out|in hindsight|grateful|thankful|felt (good|great|better|calm|proud))\b/i],
    ['question', /\?|^(how|why|what|when|where|who|which|should|could|can|do|does|is|am|are|will)\b/i],
    ['worry', /\b(worr\w*|afraid|scared|anxious|anxiety|stress\w*|nervous|overwhelm\w*|can('|no)t stop|i keep|stuck|fear\w*|tired of|not good enough|frustrat\w*|guilty|behind on)\b/i],
    ['action', /\b(todo|to-do|need to|have to|must|today i|tomorrow|call|email|book(ed)?|buy|send|sent|finish(ed)?|start(ed)?|went|did|signed up|scheduled)\b/i],
    ['goal', /\b(goal|want to|i want|hope to|aim|dream|by next|this year|someday|become)\b/i],
    ['idea', /\b(idea|maybe|what if|might|could|imagine|option)\b/i],
  ];

  const THEMES = {
    Work: 'work job career boss manager team meeting project office client deadline promotion interview salary resume colleague business startup',
    Health: 'health sleep tired gym run running exercise workout diet food eat doctor body walk walking weight sick energy headache yoga',
    Money: 'money save saving savings budget debt loan rent bill bills invest expense expenses spend spending afford bank tax cost',
    People: 'friend friends family mother father mom dad mum brother sister partner wife husband love relationship people lonely date marriage kids son daughter',
    Learning: 'learn learning study exam course class read reading book school college degree skill language practice teacher code coding',
    Self: 'feel feeling mind confidence confident calm anxious anxiety stress habit myself purpose meaning happy sad fear journal meditate meditation focus',
    Home: 'home house apartment room clean cleaning move moving kitchen garden furniture landlord repair laundry',
    Creative: 'write writing draw drawing paint music song design photo photos video art story build app blog guitar',
  };

  const STOP = new Set(('a an the and or but if so of to in on at by for from with about into over after before then than that this these those it its i me my mine we our you your he she they them his her their ' +
    'is am are was were be been being do does did have has had will would could should can may might must not no yes just very really too also more most much many some any all ' +
    'what when where who why how which there here now again still get got go going gone make made keep need want think thought thing things feel like know ive im dont cant ' +
    'one two day today tomorrow yesterday week month year time every each because as up out off even only maybe something anything someone doesnt didnt isnt wont ill id thats enough already let lets both way new first next last back take taking took ' +
    // Words that say what kind of thought it is, not what it is about.
    'worry worried worries worrying afraid scared anxious nervous stressed overwhelmed stuck frustrated decide decided decision choose chose chosen realise realised realize realized learned learnt notice noticed ' +
    'remember felt feels hope idea goal keeps better bad badly good well late early long much whether instead ask asked start started stop finish finished went really actually').split(' '));

  const words = (t) => (String(t).toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) || []);

  function stem(w) {
    if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (w.length > 3 && /([^aeiouls])\1$/.test(w)) w = w.slice(0, -1);
    return w.length > 3 && w.endsWith('e') ? w.slice(0, -1) : w;
  }
  const isKey = (w) => w.length > 2 && !STOP.has(w);
  const terms = (t) => words(t).filter(isKey).map(stem);

  const THEME_INDEX = new Map();
  for (const [name, list] of Object.entries(THEMES)) {
    for (const w of list.split(' ')) if (!THEME_INDEX.has(stem(w))) THEME_INDEX.set(stem(w), name);
  }

  const guessKind = (t) => (KIND_RULES.find(([, re]) => re.test(t.trim())) || ['idea'])[0];
  function guessTheme(t) {
    const score = {};
    for (const w of words(t)) {
      const th = THEME_INDEX.get(stem(w));
      if (th) score[th] = (score[th] || 0) + 1;
    }
    const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : 'Other';
  }

  // Messages about self-harm get support, never a prediction.
  const needsCare = (t) => /\b(suicid\w*|kill(ing)? myself|end(ing)? my life|want to die|better off dead|(hurt|harm|cut)(ting|ing)? myself|self.?harm)\b/i.test(t);

  const LINK_MIN = 0.16, LINKS_EACH = 3;

  function vectors(list) {
    const df = new Map(), bags = list.map((t) => {
      const bag = new Map();
      for (const w of terms(t.text)) bag.set(w, (bag.get(w) || 0) + 1);
      for (const w of bag.keys()) df.set(w, (df.get(w) || 0) + 1);
      return bag;
    });
    return bags.map((bag) => {
      let len = 0;
      for (const [w, n] of bag) {
        const v = n * Math.log(1 + (list.length + 1) / df.get(w));
        bag.set(w, v); len += v * v;
      }
      len = Math.sqrt(len) || 1;
      for (const [w, v] of bag) bag.set(w, v / len);
      return bag;
    });
  }

  function findLinks(list) {
    const vec = vectors(list), found = [], links = [], seen = new Set();
    const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
    const ids = new Set(list.map((t) => t.id)), blocked = new Set();
    for (const t of list) for (const o of t.unlinks || []) blocked.add(key(t.id, o));
    for (const t of list) for (const o of t.links || []) {
      const k = key(t.id, o);
      if (!ids.has(o) || o === t.id || seen.has(k)) continue;
      seen.add(k); links.push({ a: t.id, b: o, score: 1, manual: true, shared: [] });
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const k = key(list[i].id, list[j].id);
      if (seen.has(k) || blocked.has(k)) continue;
      let score = 0; const shared = [];
      for (const [w, v] of vec[i]) if (vec[j].has(w)) { score += v * vec[j].get(w); shared.push(w); }
      if (score >= LINK_MIN) found.push({ a: list[i].id, b: list[j].id, score, manual: false, shared });
    }
    const n = {};
    for (const l of found.sort((x, y) => y.score - x.score)) {
      if ((n[l.a] || 0) >= LINKS_EACH || (n[l.b] || 0) >= LINKS_EACH) continue;
      n[l.a] = (n[l.a] || 0) + 1; n[l.b] = (n[l.b] || 0) + 1; links.push(l);
    }
    return links;
  }

  const ms = (at) => new Date(at).getTime(); // no zone in the string, so this is local time
  const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  function topWords(list) {
    const m = new Map();
    for (const t of list) for (const w of new Set(words(t.text).filter(isKey))) {
      const s = stem(w), e = m.get(s) || { ids: new Set(), forms: {} };
      e.ids.add(t.id); e.forms[w] = (e.forms[w] || 0) + 1; m.set(s, e);
    }
    return [...m.values()].map((e) => ({
      word: Object.entries(e.forms).sort((a, b) => b[1] - a[1])[0][0], count: e.ids.size, ids: [...e.ids],
    })).sort((a, b) => b.count - a.count || b.word.length - a.word.length);
  }

  /** Everything derived from the raw thoughts, sorted by date of entry. */
  function analyse(raw) {
    // A sub-thought always belongs to the branch of the thought it sits under. Missing parents and circles are ignored.
    const all = new Map(raw.map((t) => [t.id, t]));
    const parentOf = (t) => {
      const seen = new Set([t.id]);
      for (let p = all.get(t.parent); p; p = all.get(p.parent)) { if (seen.has(p.id)) return undefined; seen.add(p.id); }
      return all.has(t.parent) ? t.parent : undefined;
    };
    const themeOf = (t) => { let p; while ((p = parentOf(t))) t = all.get(p); return t.theme || guessTheme(t.text); };
    const list = raw.map((t) => ({
      ...t, kind: t.kind || guessKind(t.text), theme: themeOf(t), parent: parentOf(t),
      autoKind: !t.kind, autoTheme: !t.theme && !parentOf(t),
    })).sort((a, b) => ms(a.at) - ms(b.at));
    const links = findLinks(list), byId = new Map(list.map((t) => [t.id, t])), near = new Map(list.map((t) => [t.id, []]));
    for (const l of links) { near.get(l.a).push({ id: l.b, link: l }); near.get(l.b).push({ id: l.a, link: l }); }
    const themes = new Map();
    for (const t of list) themes.set(t.theme, [...(themes.get(t.theme) || []), t]);
    return { list, links, byId, near, themes };
  }

  /** The thought plus what it connects to, at most two links away. */
  function thread(model, id) {
    const seen = new Set([id]); let edge = [id];
    for (let hop = 0; hop < 2; hop++) {
      edge = edge.flatMap((x) => (model.near.get(x) || []).map((n) => n.id)).filter((x) => !seen.has(x) && seen.add(x));
    }
    return model.list.filter((t) => seen.has(t.id));
  }

  // Starting assumption about what tends to follow what; the person's own history outweighs it as it grows.
  const PRIOR = {
    worry: { question: .4, worry: .25, idea: .15, action: .1, reflection: .1 },
    question: { idea: .4, question: .2, decision: .2, worry: .1, action: .1 },
    idea: { question: .25, decision: .25, goal: .2, action: .2, idea: .1 },
    goal: { action: .4, question: .25, worry: .15, idea: .2 },
    decision: { action: .6, worry: .15, reflection: .15, question: .1 },
    action: { reflection: .5, action: .25, question: .1, worry: .15 },
    reflection: { goal: .25, idea: .3, question: .2, decision: .1, reflection: .15 },
  };
  const PRIOR_WEIGHT = 3;

  const NEXT_TEXT = {
    worry: (x) => `What if ${x} doesn’t work out?`,
    question: (x) => `What do I actually want when it comes to ${x}?`,
    idea: (x) => `Maybe there is another way to handle ${x}`,
    goal: (x) => `I want ${x} to look different a month from now`,
    decision: (x) => `I have decided what to do about ${x}`,
    action: (x) => `I need to do one small thing about ${x}`,
    reflection: (x) => `I realised something about ${x}`,
  };

  const quoted = (x) => (x === 'this' ? x : `“${x}”`);
  const topicOf = (list, t) => {
    const own = new Set(words(t.text).filter(isKey).map(stem));
    const mine = topWords(list).filter((w) => own.has(stem(w.word)));
    const hit = mine.find((w) => THEME_INDEX.has(stem(w.word))) || mine[0]; // known subjects read best
    return hit ? hit.word : t.theme === 'Other' ? 'this' : t.theme.toLowerCase();
  };

  /** What is likely to come after this thought. Null when a prediction would be inappropriate. */
  function predict(model, id) {
    const t = model.byId.get(id);
    if (!t || needsCare(t.text)) return null;
    const counts = {}; let n = 0;
    for (const seq of model.themes.values()) for (let i = 1; i < seq.length; i++) {
      if (seq[i - 1].kind !== t.kind) continue;
      counts[seq[i].kind] = (counts[seq[i].kind] || 0) + 1; n++;
    }
    const topic = topicOf(thread(model, id), t);
    const next = Object.keys(KINDS).map((kind) => ({
      kind, seen: counts[kind] || 0,
      p: ((counts[kind] || 0) + PRIOR_WEIGHT * (PRIOR[t.kind][kind] || 0)) / (n + PRIOR_WEIGHT),
      text: NEXT_TEXT[kind](quoted(topic)),
    })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 3);

    const seq = model.themes.get(t.theme), gaps = [];
    for (let i = 1; i < seq.length; i++) gaps.push((ms(seq[i].at) - ms(seq[i - 1].at)) / 864e5);
    const gap = gaps.length >= 2 ? median(gaps) : null;

    const jump = {}; let m = 0;
    for (let i = 1; i < model.list.length; i++) {
      if (model.list[i - 1].theme !== t.theme || model.list[i].theme === t.theme) continue;
      jump[model.list[i].theme] = (jump[model.list[i].theme] || 0) + 1; m++;
    }
    const top = Object.entries(jump).sort((a, b) => b[1] - a[1])[0];
    return {
      next, basedOn: n, topic, gapDays: gap,
      due: gap === null ? null : new Date(ms(seq[seq.length - 1].at) + gap * 864e5),
      leadsTo: top && top[1] >= 2 ? { theme: top[0], seen: top[1], of: m } : null,
    };
  }

  const STEPS = [
    { id: 'name', title: 'Name it', kinds: ['worry', 'goal', 'idea', 'reflection'], write: 'worry', ask: (x) => `In one sentence, what is really going on with ${x}?` },
    { id: 'ask', title: 'Ask the real question', kinds: ['question'], write: 'question', ask: (x) => `If I could get one answer about ${x}, what would I ask?` },
    { id: 'options', title: 'List your options', kinds: ['idea'], write: 'idea', ask: (x) => `What are two or three things I could do about ${x}, including nothing?` },
    { id: 'decide', title: 'Choose one', kinds: ['decision'], write: 'decision', ask: (x) => `Which option for ${x} would I still be happy with in a month?` },
    { id: 'act', title: 'Take a small action', kinds: ['action'], write: 'action', ask: (x) => `What can I do about ${x} in the next 24 hours, in under 15 minutes?` },
    { id: 'learn', title: 'Look back', kinds: ['reflection'], write: 'reflection', ask: (x) => `What changed about ${x}, and what would I do again?` },
  ];

  /** Six steps from a raw thought to clarity, ticked off by what the thread already holds. */
  function clarity(model, id) {
    const t = model.byId.get(id);
    if (!t || needsCare(t.text)) return null;
    const th = thread(model, id), topic = topicOf(th, t), used = new Set();
    const steps = STEPS.map((s) => {
      // one thought can complete one step only
      const by = th.find((x) => !used.has(x.id) && s.kinds.includes(x.kind));
      if (by) used.add(by.id);
      return { id: s.id, title: s.title, write: s.write, prompt: s.ask(quoted(topic)), by: by || null };
    });
    const done = steps.filter((s) => s.by).length;
    return { steps, done, next: steps.find((s) => !s.by) || null, topic, size: th.length };
  }

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const PARTS = [['Night', 0], ['Morning', 5], ['Afternoon', 12], ['Evening', 17], ['Night', 22]];
  const partOf = (h) => PARTS.filter((p) => h >= p[1]).pop()[0];

  function patterns(model) {
    const { list, themes } = model, out = [];
    const days = DAYS.map((d) => ({ name: d, count: 0 })), parts = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 }, kinds = {};
    for (const t of list) {
      const d = new Date(t.at);
      days[d.getDay()].count++; parts[partOf(d.getHours())]++; kinds[t.kind] = (kinds[t.kind] || 0) + 1;
    }
    for (const [name, seq] of themes) {
      const open = [];
      for (const t of seq) { // worries and questions since the last decision or action
        if (t.kind === 'decision' || t.kind === 'action') open.length = 0;
        else if (t.kind === 'worry' || t.kind === 'question') open.push(t);
      }
      if (open.length >= 3) out.push({ type: 'loop', title: `${name} is going in circles`, text: `${open.length} worries or questions in a row, with no decision or action since.`, ids: open.map((t) => t.id) });
      const rated = seq.filter((t) => t.mood), all = list.filter((t) => t.mood);
      if (rated.length >= 3 && all.length > rated.length) {
        const avg = (a) => a.reduce((s, t) => s + t.mood, 0) / a.length, diff = avg(rated) - avg(all);
        if (Math.abs(diff) >= .6) out.push({ type: 'mood', title: `${name} ${diff > 0 ? 'lifts' : 'lowers'} your mood`, text: `Average mood ${avg(rated).toFixed(1)} out of 5 here, against ${avg(all).toFixed(1)} overall.`, ids: rated.map((t) => t.id) });
      }
    }
    if (list.length >= 8) {
      const [part, n] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
      if (n / list.length >= .4) out.push({ type: 'time', title: `You think most in the ${part.toLowerCase()}`, text: `${n} of ${list.length} thoughts were entered then.`, ids: list.filter((t) => partOf(new Date(t.at).getHours()) === part).map((t) => t.id) });
    }
    for (const w of topWords(list).filter((x) => x.count >= 3).slice(0, 3)) {
      out.push({ type: 'word', title: `“${w.word}” keeps coming back`, text: `It appears in ${w.count} separate thoughts.`, ids: w.ids });
    }
    return { insights: out, days, parts, kinds, themes: [...themes].map(([name, s]) => ({ name, count: s.length })).sort((a, b) => b.count - a.count) };
  }

  /** Reads an exported file; throws with a readable message when it is not one. */
  function parseBackup(text) {
    let d; try { d = JSON.parse(text); } catch { throw new Error('That file is not a thought map backup.'); }
    const rows = Array.isArray(d) ? d : d && d.thoughts;
    if (!Array.isArray(rows)) throw new Error('That file is not a thought map backup.');
    const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
    return rows.filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string' && t.text.trim() && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(t.at) && !isNaN(ms(t.at))).map((t) => ({
      id: t.id, text: t.text, at: t.at, mood: [1, 2, 3, 4, 5].includes(t.mood) ? t.mood : null,
      ...(Object.hasOwn(KINDS, t.kind) ? { kind: t.kind } : {}),
      ...(typeof t.theme === 'string' && t.theme.trim() ? { theme: t.theme.trim().slice(0, 24) } : {}),
      ...(typeof t.parent === 'string' ? { parent: t.parent } : {}),
      ...(t.sample === true ? { sample: true } : {}),
      links: strs(t.links), unlinks: strs(t.unlinks),
    }));
  }

  /** The parts of a backup that are not thoughts: own branches, branch colours, renamed branches and the centre text. */
  function parseExtras(d) {
    const name = (x) => (typeof x === 'string' ? x.trim().slice(0, 24) : ''), pairs = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o) : []);
    return {
      branches: [...new Set((Array.isArray(d?.branches) ? d.branches : []).map(name).filter(Boolean))].slice(0, 200),
      alias: Object.fromEntries(pairs(d?.alias).filter(([k, v]) => name(k) && name(v)).map(([k, v]) => [k, name(v)])),
      col: Object.fromEntries(pairs(d?.col).filter(([k, v]) => name(k) && /^#[0-9a-f]{6}$/i.test(v))),
      me: name(d?.me) || 'Me',
    };
  }

  return { parseExtras, KINDS, THEMES: [...Object.keys(THEMES), 'Other'], guessKind, guessTheme, needsCare, analyse, thread, predict, clarity, patterns, parseBackup };
});
