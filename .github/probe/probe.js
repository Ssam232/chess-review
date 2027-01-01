// Temporary measurement: how long does chess.com's CDN hold each list, and does the browser path (CORS) work?
const B = "https://api.chess.com/pub/player/ssam232/games/", d = new Date(), ym = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const H = { "User-Agent": "chess-review-bot/1.0 (diagnostic; github.com/Ssam232/chess-review)" };
const S = {}, t0 = Date.now(), el = () => Math.round((Date.now() - t0) / 1000) + "s";
async function one(name, p, cond) {
  const s = S[name] ||= { n: 0 }; const r = await fetch(B + p, { headers: { ...H, ...(cond && s.etag ? { "If-None-Match": s.etag } : {}) } }); const t = await r.text();
  const age = +(r.headers.get("age") || 0), cf = r.headers.get("cf-cache-status"), lm = r.headers.get("last-modified"); s.n++;
  let last = s.last; if (r.status === 200) { s.etag = r.headers.get("etag"); last = p.endsWith("pgn") ? [...t.matchAll(/\[EndTime "([^"]+)"/g)].map(m => m[1]).sort().pop() : new Date(Math.max(...JSON.parse(t).games.map(g => g.end_time)) * 1000).toISOString().slice(11, 19); }
  if (s.n === 1 || lm !== s.lm || last !== s.last || cf !== s.cf || age < s.age) console.log("RES", el(), name, r.status, "cf=" + cf, "age=" + age, "prevAge=" + s.age, "gen=" + (lm || "").slice(-17, -9), "newest=" + last, "colo=" + (r.headers.get("cf-ray") || "").split("-")[1]);
  Object.assign(s, { age, lm, last, cf });
}
(async () => {
  for (const o of ["https://chess-reviewer.streamlit.app"]) { const r = await fetch(B + ym, { headers: { ...H, Origin: o } }); console.log("RES CORS", r.status, "allow-origin=" + r.headers.get("access-control-allow-origin")); }
  while (Date.now() - t0 < 14 * 60e3) {
    for (const a of [["live", "live/600/0"], ["live-cond", "live/600/0", 1], ["month", ym], ["month-cond", ym, 1], ["pgn", ym + "/pgn"]]) try { await one(...a); } catch (e) { console.log("RES ERR", a[0], e.message); }
    await new Promise(r => setTimeout(r, 15000));
  }
  for (const k in S) console.log("RES END", k, "last age", S[k].age, "newest", S[k].last);
})();
