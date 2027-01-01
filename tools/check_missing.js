// Diagnostic (temporary): which of chess.com's public API lists is freshest, and how long is each cached?
const H = { "User-Agent": "chess-review-bot/1.0 (diagnostic; github.com/Ssam232/chess-review)" };
(async () => {
  const d = new Date(), ym = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`, B = "https://api.chess.com/pub/player/ssam232";
  const t0 = Date.now();
  for (let round = 0; round < 5; round++) {
    for (const p of [`/games/live/600/0`, `/games/${ym}`, `/games/${ym}/pgn`, `/stats`, `/is-online`, ``]) {
      try {
        const r = await fetch(B + p, { headers: H }), t = await r.text(); let last = "-";
        if (p.endsWith("/pgn")) { const e = [...t.matchAll(/\[White "([^"]+)"\]\s*\[Black "([^"]+)"\][\s\S]*?\[EndTime "([^"]+)"\]/g)].map(m => m[3] + " " + m[1] + "-" + m[2]).sort(); last = e[e.length - 1] || "-"; }
        else if (p.includes("games")) { const g = (JSON.parse(t).games || []).sort((a, b) => a.end_time - b.end_time).pop(); last = g ? new Date(g.end_time * 1000).toISOString().slice(11, 19) + " " + g.white.username + "-" + g.black.username : "-"; }
        else if (p === "/stats") last = new Date(JSON.parse(t).chess_rapid.last.date * 1000).toISOString().slice(11, 19);
        console.log("RES", Math.round((Date.now() - t0) / 1000) + "s", p || "/", r.status, "cc=" + r.headers.get("cache-control"), "age=" + r.headers.get("age"), "cf=" + r.headers.get("cf-cache-status"), "lm=" + r.headers.get("last-modified"), "last=" + last);
      } catch (e) { console.log("RES", p, "ERR", e.message); }
    }
    if (round < 4) await new Promise(r => setTimeout(r, 20000));
  }
})();
