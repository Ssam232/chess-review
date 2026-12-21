// Lists his latest chess.com games and whether each has a review yet (diagnostic, run by hand)
const fs = require("fs"), U = "ssam232", idx = JSON.parse(fs.readFileSync("frontend/reviews/index.json", "utf8"));
const have = new Set(idx.games.flatMap(g => [g.id, String(g.url || "").split("/").pop()]));
(async () => {
  const H = { "User-Agent": "chess-review-bot/1.0 (diagnostic)" }, all = [];
  for (const tc of ["600/0", "300/0", "60/0", "180/0", "180/2", "300/2", "600/5", "900/10", "120/1"]) {
    const r = await fetch(`https://api.chess.com/pub/player/${U}/games/live/${tc}`, { headers: H }); if (!r.ok) { console.log(tc, r.status); continue; }
    const j = await r.json(); console.log(tc, "games:", j.games.length); all.push(...j.games.slice(-10));
  }
  const now = new Date(); const m = await (await fetch(`https://api.chess.com/pub/player/${U}/games/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`, { headers: H })).json();
  all.push(...(m.games || []).slice(-10));
  const seen = new Set();
  all.sort((a, b) => b.end_time - a.end_time).filter(g => { const k = g.url.split("/").pop(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12)
    .forEach(g => console.log(new Date(g.end_time * 1000).toISOString(), g.time_control, g.white.username, "vs", g.black.username, g.rules, g.url.split("/").pop(), have.has(g.url.split("/").pop()) || have.has(g.uuid) ? "HAVE" : "MISSING"));
})();
