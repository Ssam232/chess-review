// Diagnostic (temporary): his latest chess.com games and whether each has a review yet
const fs = require("fs"), U = "ssam232", idx = JSON.parse(fs.readFileSync("frontend/reviews/index.json", "utf8"));
const have = new Set(idx.games.flatMap(g => [g.id, String(g.url || "").split("/").pop()]));
(async () => {
  const H = { "User-Agent": "chess-review-bot/1.0 (diagnostic)" }, all = [];
  for (const tc of ["600/0", "300/0", "60/0"]) { const r = await fetch(`https://api.chess.com/pub/player/${U}/games/live/${tc}`, { headers: H }); if (r.ok) all.push(...(await r.json()).games.slice(-6)); }
  all.sort((a, b) => b.end_time - a.end_time).slice(0, 6).forEach(g => console.log("GAME", new Date(g.end_time * 1000).toISOString(), g.time_control, g.white.username, "vs", g.black.username, have.has(g.url.split("/").pop()) ? "HAVE" : "MISSING"));
})();
