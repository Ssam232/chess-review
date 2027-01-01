// Diagnostic (temporary): his latest chess.com games in every common time control, and whether each has a review yet
const fs = require("fs"), U = "ssam232", idx = JSON.parse(fs.readFileSync("frontend/reviews/index.json", "utf8"));
const have = new Set(idx.games.flatMap(g => [g.id, String(g.url || "").split("/").pop()]));
(async () => {
  const H = { "User-Agent": "chess-review-bot/1.0 (diagnostic)" }, all = [];
  for (const tc of ["600/0","300/0","60/0","180/0","180/2","300/2","300/3","300/5","600/5","600/10","900/10","900/0","1200/0","1800/0","1800/20","3600/0","120/1","60/1","30/0","600/2","420/0","2700/45","900/5"]) {
    const r = await fetch(`https://api.chess.com/pub/player/${U}/games/live/${tc}`, { headers: H });
    if (r.ok) { const g = (await r.json()).games || []; if (g.length) console.log("TC", tc, g.length, new Date(g[g.length-1].end_time*1000).toISOString()); all.push(...g.slice(-4)); } }
  const now = new Date(), m = await (await fetch(`https://api.chess.com/pub/player/${U}/games/${now.getUTCFullYear()}/${String(now.getUTCMonth()+1).padStart(2,"0")}`, { headers: H })).json(); all.push(...(m.games||[]).slice(-6));
  const d = await (await fetch(`https://api.chess.com/pub/player/${U}/games`, { headers: H })).json(); console.log("DAILY in progress", (d.games||[]).length);
  const st = await (await fetch(`https://api.chess.com/pub/player/${U}/stats`, { headers: H })).json();
  for (const k of Object.keys(st)) if (st[k] && st[k].last) console.log("STAT", k, st[k].last.rating, new Date(st[k].last.date*1000).toISOString());
  const seen = new Set();
  all.sort((a, b) => b.end_time - a.end_time).filter(g => { const k = g.url.split("/").pop(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8)
    .forEach(g => console.log("GAME", new Date(g.end_time * 1000).toISOString(), g.time_control, g.time_class, g.rules, g.white.username, "vs", g.black.username, have.has(g.url.split("/").pop()) ? "HAVE" : "MISSING"));
})();
