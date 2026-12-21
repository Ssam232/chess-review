// One-off probe: does the live-by-time-control endpoint support cheap conditional requests? (not part of the app)
const U = "ssam232";
(async () => {
  for (const tc of ["600/0", "300/0"]) {
    const u = `https://api.chess.com/pub/player/${U}/games/live/${tc}`, H = { "User-Agent": "chess-review/1.0 (github.com/Ssam232/chess-review)" };
    const t0 = Date.now(), r = await fetch(u, { headers: H }), t = await r.text();
    const et = r.headers.get("etag"), lm = r.headers.get("last-modified");
    console.log(`${tc}: ${r.status} ${t.length}B in ${Date.now() - t0}ms etag=${et} lm=${lm} enc=${r.headers.get("content-encoding")}`);
    for (const [name, h] of [["etag", et && { "If-None-Match": et }], ["lm", lm && { "If-Modified-Since": lm }]]) {
      if (!h) continue; const t1 = Date.now(), r2 = await fetch(u, { headers: { ...H, ...h } }); const b = await r2.text();
      console.log(`   conditional ${name}: ${r2.status} ${b.length}B in ${Date.now() - t1}ms`);
    }
    const j = JSON.parse(t), last = j.games[j.games.length - 1];
    console.log(`   games=${j.games.length} last end=${new Date(last.end_time * 1000).toISOString()} has pgn=${!!last.pgn} uuid=${last.uuid}`);
  }
})();
