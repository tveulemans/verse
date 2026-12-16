/* Sync for Verse: keeps songs and progress in one JSON file (data.json) in a private GitHub repository,
 * through the GitHub contents API. Devices merge their data, so practising on one does not overwrite the other.
 * The merge rules are pure functions so they can be tested without a browser. */
(function (root) {
  'use strict';

  const PATH = 'data.json';
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const num = (v) => Number(v) || 0;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }
  /* The newer of two dated records. Undated ones (from before sync) are ranked by number of attempts. */
  function newer(x, y) {
    if (!x) return y;
    if (!y) return x;
    const d = num(x.t) - num(y.t) || (num(x.ok) + num(x.miss)) - (num(y.ok) + num(y.miss));
    if (d) return d > 0 ? x : y;
    return stable(x) >= stable(y) ? x : y;
  }
  /* Line or word results: newest wins per entry; anything older than a progress reset is dropped. */
  function entries(a, b, reset) {
    a = obj(a); b = obj(b);
    const out = {};
    for (const k of Object.keys(a).concat(Object.keys(b))) {
      const e = newer(has(a, k) ? a[k] : undefined, has(b, k) ? b[k] : undefined);
      if (e && (!reset || num(e.t) > reset)) out[k] = e;
    }
    return out;
  }
  function mergeSong(x, y) {
    const reset = Math.max(num(x.reset), num(y.reset));
    const textOf = (s) => stable([num(s.mod), s.example ? 0 : 1, s.title, s.artist, s.lyrics]);
    const text = num(x.mod) !== num(y.mod) ? (num(x.mod) > num(y.mod) ? x : y) : textOf(x) >= textOf(y) ? x : y;
    const xs = obj(x.stats), ys = obj(y.stats), xw = obj(xs.words), yw = obj(ys.words);
    const best = {};
    for (const [song, words] of [[x, xw], [y, yw]]) {
      if (num(song.reset) < reset) continue;                      // a best score from before the reset
      for (const p in obj(words.best)) best[p] = Math.max(best[p] || 0, num(words.best[p]));
    }
    const out = Object.assign({}, text, {
      stats: { lines: entries(xs.lines, ys.lines, reset), words: { best, w: entries(xw.w, yw.w, reset) } },
    });
    const focus = newer(x.focus, y.focus), ladder = newer(x.ladder, y.ladder);
    if (focus) out.focus = focus;
    if (ladder) out.ladder = ladder;
    if (reset) out.reset = reset;
    return out;
  }

  function norm(d) {
    d = obj(d);
    return { v: 1, songs: Array.isArray(d.songs) ? d.songs.filter((s) => s && s.id) : [], gone: obj(d.gone) };
  }
  /* a and b are { songs: [song], gone: {id: time of deletion} }. */
  function merge(a, b) {
    a = norm(a); b = norm(b);
    const gone = {};
    for (const src of [a.gone, b.gone]) for (const id in src) gone[id] = Math.max(gone[id] || 0, num(src[id]));
    const byId = new Map();
    for (const s of a.songs.concat(b.songs)) byId.set(s.id, byId.has(s.id) ? mergeSong(byId.get(s.id), s) : mergeSong(s, s));
    const songs = [];
    for (const s of byId.values()) {
      if (has(gone, s.id)) {
        if (gone[s.id] >= num(s.mod)) continue;                    // deleted after it was last edited
        delete gone[s.id];
      }
      songs.push(s);
    }
    songs.sort((x, y) => num(y.added) - num(x.added) || String(x.id).localeCompare(String(y.id)));
    return { v: 1, songs, gone };
  }
  const same = (a, b) => stable(norm(a)) === stable(norm(b));

  /* Restoring a backup replaces everything, so date it "now" to make it win over what other devices hold. */
  function restamp(backup, current, now) {
    const songs = backup.songs.map((s) => {
      const c = JSON.parse(JSON.stringify(s));
      const stats = obj(c.stats), words = obj(stats.words);
      for (const set of [stats.lines, words.w]) for (const k in obj(set)) set[k].t = now + 1;
      for (const k of ['focus', 'ladder']) if (c[k]) c[k].t = now + 1;
      c.mod = now + 1;
      c.reset = now;
      return c;
    });
    const gone = Object.assign({}, obj(current.gone));
    for (const s of current.songs) gone[s.id] = now;
    for (const s of songs) delete gone[s.id];
    return { v: 1, updatedAt: now, songs, gone };
  }

  function bytesToB64(u) {
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const textToB64 = (s) => bytesToB64(new TextEncoder().encode(s));
  const b64ToText = (b) => new TextDecoder().decode(Uint8Array.from(atob(String(b).replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  function explain(status, where) {
    if (status === 401) return 'GitHub refused the token. Check that it is correct and has not expired.';
    if (status === 403) return 'GitHub says no (403). The token may lack "Contents: read and write", or the rate limit was hit.';
    if (status === 404) return 'The repository was not found, or the token has no access to it.';
    return 'GitHub answered ' + status + (where ? ' (' + where + ')' : '') + '.';
  }

  /* cfg: { token, repo: "owner/name" }. f is fetch (a stub in tests). */
  function remote(cfg, f) {
    f = f || ((...a) => root.fetch(...a));
    const url = 'https://api.github.com/repos/' + cfg.repo + '/contents/' + PATH;
    const H = { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const fail = (r, where) => Object.assign(new Error(explain(r.status, where)), { status: r.status });
    return {
      async get() {
        const r = await f(url, { headers: H, cache: 'no-store' });
        if (r.status === 404) {
          const p = await f('https://api.github.com/repos/' + cfg.repo, { headers: H, cache: 'no-store' });
          if (!p.ok) throw fail(p, 'repository');
          return null;                                            // the repository exists but has no data file yet
        }
        if (!r.ok) throw fail(r, 'reading');
        const j = await r.json();
        let text;
        if (j.content && j.encoding === 'base64') text = b64ToText(j.content);
        else {                                                    // files over 1 MB come back without content
          const r2 = await f(url, { headers: Object.assign({}, H, { Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
          if (!r2.ok) throw fail(r2, 'reading');
          text = await r2.text();
        }
        return { data: JSON.parse(text), sha: j.sha };
      },
      async put(data, sha) {
        const body = { message: 'Sync ' + new Date().toISOString().slice(0, 16).replace('T', ' '), content: textToB64(JSON.stringify(data)) };
        if (sha) body.sha = sha;
        const r = await f(url, { method: 'PUT', headers: Object.assign({}, H, { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
        if (r.status === 409 || r.status === 422) throw Object.assign(new Error('The data changed on another device while syncing.'), { conflict: true });
        if (!r.ok) throw fail(r, 'saving');
      },
    };
  }

  const api = { merge, same, restamp, remote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VerseSync = api;
})(typeof self !== 'undefined' ? self : this);
