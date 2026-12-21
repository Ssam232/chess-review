// One-off probe: which chess.com source shows a just-finished game first? (not part of the app)
const U = "ssam232", now = new Date(), y = now.getUTCFullYear(), m = String(now.getUTCMonth() + 1).padStart(2, "0");
const urls = [
  `https://api.chess.com/pub/player/${U}/games/${y}/${m}`,
  `https://api.chess.com/pub/player/${U}/games/live/600/0`,
  `https://api.chess.com/pub/player/${U}/games/live/300/0`,
  `https://www.chess.com/callback/games/extended-archive?locale=en&username=${U}&gameType=live&page=1`,
  `https://www.chess.com/callback/live/archive/onlinegames?username=${U}&page=1`,
  `https://www.chess.com/callback/games/archive?username=${U}&gameType=live&page=1`,
  `https://www.chess.com/callback/user/popup/${U}`,
  `https://www.chess.com/games/archive/${U}?gameType=live`,
  `https://www.chess.com/callback/member/activity/${U}?page=1`,
  `https://www.chess.com/callback/stats/live/rapid/${U}/0`,
];
(async () => {
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": "chess-review/1.0 (github.com/Ssam232/chess-review)", "Accept": "application/json,text/html" } });
      const t = await r.text();
      const ends = [...t.matchAll(/"end_?[Tt]ime"\s*:\s*"?(\d{9,13})/g)].map(x => +x[1]).map(v => v > 1e12 ? v / 1000 : v);
      const ids = [...t.matchAll(/(?:game\/live\/|"id"\s*:\s*)(\d{9,14})/g)].map(x => x[1]).slice(0, 5);
      const latest = ends.length ? Math.max(...ends) : null;
      console.log(`\n== ${u}\n   ${r.status} ${r.headers.get("content-type")} len=${t.length} cache=${r.headers.get("cache-control")} age=${r.headers.get("age")} lastmod=${r.headers.get("last-modified")}`);
      console.log(`   latest end: ${latest ? new Date(latest * 1000).toISOString() : "none"}  ids: ${ids.join(",")}`);
      console.log(`   head: ${t.slice(0, 260).replace(/\s+/g, " ")}`);
    } catch (e) { console.log(`\n== ${u}\n   ERR ${e.message}`); }
  }
})();
