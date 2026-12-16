const assert = require('assert');
const s = require('../sync.js');

const song = (id, extra) => Object.assign({ id, title: id, artist: '', lyrics: 'la', stats: { lines: {}, words: { best: {}, w: {} } } }, extra);
const stats = (lines, best, w) => ({ lines: lines || {}, words: { best: best || {}, w: w || {} } });
const res = (t, ok, miss) => ({ ok, miss, last: 1, t });

// practice on two devices is combined: newest entry per line, highest best score
let m = s.merge(
  { songs: [song('x', { stats: stats({ a: res(5, 1, 0), b: res(2, 1, 0) }, { 50: 80 }) })] },
  { songs: [song('x', { stats: stats({ b: res(9, 2, 1), c: res(1, 1, 0) }, { 50: 60, 100: 40 }) })] });
assert.deepStrictEqual(Object.keys(m.songs[0].stats.lines).sort(), ['a', 'b', 'c']);
assert.strictEqual(m.songs[0].stats.lines.b.t, 9);
assert.deepStrictEqual(m.songs[0].stats.words.best, { 50: 80, 100: 40 });

// the newer text wins, and keeps the other side's progress
m = s.merge({ songs: [song('x', { mod: 5, title: 'old', stats: stats({ a: res(8, 1, 0) }) })] }, { songs: [song('x', { mod: 7, title: 'new' })] });
assert.strictEqual(m.songs[0].title, 'new');
assert.ok(m.songs[0].stats.lines.a);

// a reset drops older results and best scores, not newer ones
m = s.merge({ songs: [song('x', { reset: 5 })] }, { songs: [song('x', { stats: stats({ a: res(2, 1, 0), b: res(8, 1, 0) }, { 50: 90 }) })] });
assert.deepStrictEqual(Object.keys(m.songs[0].stats.lines), ['b']);
assert.deepStrictEqual(m.songs[0].stats.words.best, {});

// deletion carries over, including for the undated example song; a later edit survives it
m = s.merge({ songs: [], gone: { example: 6 } }, { songs: [song('example')] });
assert.strictEqual(m.songs.length, 0);
m = s.merge({ songs: [], gone: { x: 6 } }, { songs: [song('x', { mod: 9 })] });
assert.strictEqual(m.songs.length, 1);
assert.ok(!('x' in m.gone));

// data from before sync (no dates) is kept, and merging is stable
const old = { songs: [song('x', { stats: stats({ a: { ok: 3, miss: 0, last: 1 } }), focus: { from: 0, to: 1 } })] };
const once = s.merge(old, null);
assert.strictEqual(once.songs[0].stats.lines.a.ok, 3);
assert.deepStrictEqual(once.songs[0].focus, { from: 0, to: 1 });
assert.ok(s.same(once, s.merge(once, once)));

// a restored backup wins over what another device holds
const current = { songs: [song('x', { mod: 50, title: 'now', stats: stats({ z: res(60, 1, 0) }) }), song('y', { mod: 50 })], gone: {} };
const restored = s.restamp({ songs: [song('x', { title: 'backup', stats: stats({ a: { ok: 1, miss: 0, last: 1 } }) })] }, current, 100);
m = s.merge(restored, current);
assert.deepStrictEqual(m.songs.map((x) => x.title), ['backup']);
assert.deepStrictEqual(Object.keys(m.songs[0].stats.lines), ['a']);

(async () => {
  let stored = null, sha = 0;
  const f = async (url, o = {}) => {
    const r = (status, body) => ({ status, ok: status < 300, json: async () => body });
    if (!url.includes('/contents/')) return r(200, {});
    if (o.method === 'PUT') {
      const b = JSON.parse(o.body);
      if (stored && b.sha !== String(sha)) return r(409, {});
      stored = b.content; sha++;
      return r(200, {});
    }
    return stored ? r(200, { sha: String(sha), encoding: 'base64', content: stored }) : r(404, {});
  };
  const c = s.remote({ token: 't', repo: 'o/r' }, f);
  assert.strictEqual(await c.get(), null);
  await c.put({ v: 1, songs: [song('é')] }, null);
  assert.strictEqual((await c.get()).data.songs[0].id, 'é');
  await assert.rejects(() => c.put({}, 'stale'), (e) => e.conflict === true);
  console.log('sync tests passed');
})();
