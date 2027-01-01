// Diagnostic (temporary): does a cache-busting query string get a fresher list from chess.com?
const U = "ssam232", H = { "User-Agent": "chess-review-bot/1.0 (diagnostic)" };
(async () => {
  const d = new Date(), ym = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  for (const list of ["live/600/0", ym]) for (const q of ["", `?_=${Date.now()}`, `?v=${Math.random().toString(36).slice(2)}`]) {
    const r = await fetch(`https://api.chess.com/pub/player/${U}/games/${list}${q}`, { headers: { ...H, "Cache-Control": "no-cache", "Pragma": "no-cache" } });
    const j = r.ok ? await r.json() : null, g = j && j.games && j.games[j.games.length - 1];
    console.log("RES", list, q || "(plain)", r.status, "age=" + r.headers.get("age"), "cache=" + (r.headers.get("cf-cache-status") || r.headers.get("x-cache")), "last=" + (g ? new Date(g.end_time * 1000).toISOString() + " " + g.white.username + "-" + g.black.username : "-"));
  }
  const st = await (await fetch(`https://api.chess.com/pub/player/${U}/stats?_=${Date.now()}`, { headers: H })).json();
  console.log("RES stats rapid last", new Date(st.chess_rapid.last.date * 1000).toISOString());
})();
