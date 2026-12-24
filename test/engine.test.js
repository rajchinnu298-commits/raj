const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../web/engine.js');

let n = 0;
const T = (text, at = '2026-01-01T09:00', extra = {}) => ({ id: 't' + ++n, text, at, mood: null, links: [], unlinks: [], ...extra });

test('guesses the kind and theme of a thought', () => {
  assert.equal(E.guessKind('Should I take the job?'), 'question');
  assert.equal(E.guessKind('I am worried about money'), 'worry');
  assert.equal(E.guessKind('I decided to stay'), 'decision');
  assert.equal(E.guessKind('I realised I like mornings'), 'reflection');
  assert.equal(E.guessTheme('My boss moved the deadline'), 'Work');
  assert.equal(E.guessTheme('zzz'), 'Other');
});

test('links thoughts that share meaningful words, not filler words', () => {
  const a = T('Worried about the piano recital'), b = T('Practise piano for the recital'), c = T('I really want to do something about this');
  const m = E.analyse([a, b, c]);
  assert.equal(m.links.length, 1);
  assert.deepEqual([m.links[0].a, m.links[0].b].sort(), [a.id, b.id].sort());
});

test('removed links stay removed, manual links are kept, dangling ones ignored', () => {
  const a = T('piano recital'), b = T('piano recital again', undefined, { unlinks: [a.id] }), c = T('buy milk', undefined, { links: [a.id, 'gone'] });
  const m = E.analyse([a, b, c]);
  assert.equal(m.links.length, 1);
  assert.ok(m.links[0].manual);
});

test('prediction starts from the general pattern and learns from history', () => {
  const only = T('I am worried about my job');
  const p0 = E.predict(E.analyse([only]), only.id);
  assert.equal(p0.basedOn, 0);
  assert.equal(p0.next[0].kind, 'question');
  const list = [];
  for (let i = 0; i < 12; i++) list.push(T(i % 2 ? 'Emailed my boss' : 'Worried about my boss', `2026-01-${String(i + 1).padStart(2, '0')}T09:00`, { kind: i % 2 ? 'action' : 'worry' }));
  const p = E.predict(E.analyse(list), list[10].id);
  assert.equal(p.next[0].kind, 'action');
  assert.equal(p.basedOn, 6);
  assert.equal(p.gapDays, 1);
  assert.ok(p.next.reduce((s, x) => s + x.p, 0) <= 1.0001);
});

test('every clarity step is completed by a different thought', () => {
  const a = T('Maybe a new guitar'), m = E.analyse([a]);
  const c = E.clarity(m, a.id);
  assert.equal(c.done, 1);
  assert.equal(c.next.id, 'ask');
  const q = T('Which guitar?', undefined, { links: [a.id] });
  assert.equal(E.clarity(E.analyse([a, q]), a.id).done, 2);
});

test('finds a loop, and a decision ends it', () => {
  const l = [1, 2, 3].map((d) => T('Worried about rent', `2026-01-0${d}T09:00`));
  const loops = (x) => E.patterns(E.analyse(x)).insights.filter((i) => i.type === 'loop').length;
  assert.equal(loops(l), 1);
  assert.equal(loops([...l, T('I decided to pay rent early', '2026-01-04T09:00')]), 0);
});

test('no predictions for thoughts about self-harm', () => {
  const a = T('I want to die'), m = E.analyse([a]);
  assert.equal(E.predict(m, a.id), null);
  assert.equal(E.clarity(m, a.id), null);
});

test('works with no thoughts and with non-English text', () => {
  assert.deepEqual(E.patterns(E.analyse([])).insights, []);
  assert.equal(E.analyse([T('నా ఉద్యోగం గురించి ఆందోళన'), T('ఉద్యోగం మారాలా')]).links.length, 1);
});

test('backup import rejects junk and drops bad rows', () => {
  assert.throws(() => E.parseBackup('nope'), /not a thought map/);
  assert.throws(() => E.parseBackup('{}'), /not a thought map/);
  const good = T('hello');
  assert.deepEqual(E.parseBackup(JSON.stringify({ thoughts: [good, { id: 1 }, { ...good, at: 'x' }] })), [good]);
});

test('words like "decided" are not treated as the subject', () => {
  const a = T('I decided to call my sister'), b = T('I decided to save money');
  const m = E.analyse([a, b]);
  assert.equal(m.links.length, 0);
  assert.equal(E.predict(m, a.id).topic, 'sister');
});

test('sub-thoughts belong to the branch of the thought they sit under', () => {
  const a = T('zzz', undefined, { theme: 'Garden' }), b = T('my boss called', undefined, { parent: a.id }), c = T('buy milk', undefined, { parent: b.id });
  const lost = T('my boss again', undefined, { parent: 'gone' }), x = T('one'), y = T('two', undefined, { parent: x.id }); x.parent = y.id;
  const m = E.analyse([c, b, a, lost, x, y]);
  assert.equal(m.byId.get(c.id).theme, 'Garden');
  assert.equal(m.byId.get(lost.id).theme, 'Work');
  assert.equal(m.byId.get(lost.id).parent, undefined);
  assert.equal(m.list.length, 6);
  assert.equal(E.parseBackup(JSON.stringify({ thoughts: [a, b] }))[1].parent, a.id);
});

test('reads branches from a backup and drops anything malformed', () => {
  const x = E.parseExtras({ branches: ['Garden', 'Garden', 5, ' '], alias: { Work: 'Job', Home: 3 }, col: { Job: '#112233', Bad: 'red;x' }, me: '' });
  assert.deepEqual(x, { branches: ['Garden'], alias: { Work: 'Job' }, col: { Job: '#112233' }, me: 'Me' });
  assert.deepEqual(E.parseExtras(undefined).branches, []);
});
