#!/usr/bin/env node
/* Checks the app against chess.com's own public data and prints what doesn't match:
     - finished games chess.com lists that the app doesn't have, and games in the app chess.com doesn't list
     - time control (bullet, blitz, rapid), result, ratings, move count and clock times of every saved game
     - how long each game took to show up here, and how fresh chess.com's lists were (their cache headers)
   Read only. Run it from Actions → Audit → Run workflow, or `node tools/audit.js`. Exit code 1 = something doesn't match. */
"use strict";
const fs = require("fs"), path = require("path"), F = path.join(__dirname, "..", "frontend"), R = path.join(F, "reviews");
globalThis.Chess = require(path.join(F, "lib/chess.js")).Chess; require(path.join(F, "analyzer.js")); require(path.join(F, "shared.js"));
const idx = JSON.parse(fs.readFileSync(path.join(R, "index.json"), "utf8")), USER = process.env.CHESS_USER || idx.user, API = `https://api.chess.com/pub/player/${USER.toLowerCase()}`;
const HEAD = { "User-Agent": `chess-review-bot/1.0 (personal game review for ${USER})` }, num = u => String(u || "").split("/").pop();
const bad = []; const say = (...a) => console.log(...a), miss = m => { bad.push(m); };
async function get(p) {
  const r = await fetch(API + p, { headers: HEAD }), h = k => r.headers.get(k);
  say(`GET ${p} → ${r.status} · cache ${h("cf-cache-status")} · age ${h("age")} · ${h("cache-control")} · modified ${h("last-modified")} · date ${h("date")} · etag ${h("etag")}`);
  return r.ok ? r.json() : null;
}
(async () => {
  const first = Math.min(...idx.games.map(g => g.end)), arch = (await get("/games/archives")).archives.filter(u => { const [y, m] = u.split("/").slice(-2).map(Number); return Date.UTC(y, m, 1) / 1000 > first; });
  let theirs = []; for (const u of arch) theirs.push(...((await get(u.slice(u.indexOf("/games/")))) || { games: [] }).games);
  theirs = theirs.filter(g => g.rules === "chess" && g.time_class !== "daily" && g.end_time >= first);
  const seen = new Map(idx.games.map(g => [num(g.url), g])), have = new Map(theirs.map(g => [num(g.url), g]));
  for (const tc of ["600/0", "300/0", "60/0"]) for (const g of ((await get("/games/live/" + tc)) || { games: [] }).games) if (g.end_time >= first && !have.has(num(g.url))) { say("only on the per-time-control list:", g.url); have.set(num(g.url), g); }
  say(`\nchess.com lists ${have.size} games since ${new Date(first * 1e3).toISOString()}; the app has ${seen.size}`);
  for (const [k, g] of have) if (!seen.has(k)) miss(`not in the app: ${g.url} ended ${new Date(g.end_time * 1e3).toISOString()}`);
  for (const [k, g] of seen) if (!have.has(k)) miss(`in the app but not on chess.com's list: ${g.url}`);
  let clocks = 0, acc = [];
  for (const [k, c] of have) {
    const g = seen.get(k); if (!g) continue;
    const D = JSON.parse(fs.readFileSync(path.join(R, g.file), "utf8")), me = g.heroColor === "w" ? c.white : c.black, at = `${g.url}: `;
    if (g.timeClass !== c.time_class || Shared.timeClass(c.time_control) !== c.time_class) miss(at + `time control ${c.time_control} is ${c.time_class}, the app says ${g.timeClass}`);
    if (+g.whiteElo !== c.white.rating || +g.blackElo !== c.black.rating) miss(at + "ratings differ");
    const res = me.result === "win" ? "win" : (c.white.result === "win" || c.black.result === "win") ? "loss" : "draw"; if (g.summary.heroResult !== res) miss(at + `result ${res}, the app says ${g.summary.heroResult}`);
    const ck = [...c.pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]);
    if (ck.length !== D.moves.length) miss(at + `${ck.length} clock times for ${D.moves.length} moves`); else if (!D.clocks || ck.some((v, i) => Math.abs(v - D.clocks[i].left) > .051)) miss(at + "clock times differ"); else clocks++;
    if (c.accuracies) acc.push({ url: g.url, us: D.accuracy, them: [c.accuracies.white, c.accuracies.black] });
  }
  say(`clock times identical in ${clocks} of ${seen.size} games`);
  if (acc.length) { const d = acc.flatMap(a => [a.us[0] - a.them[0], a.us[1] - a.them[1]]); say(`accuracy against chess.com's own, where it has one (${acc.length} games): average difference ${(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1)}, typical size ${(d.reduce((a, b) => a + Math.abs(b), 0) / d.length).toFixed(1)}`); acc.forEach(a => say("  ", a.url, a.us.join(" / "), "chess.com:", a.them.join(" / "))); }
  const st = await get("/stats"); for (const tc of ["bullet", "blitz", "rapid"]) { const s = st && st["chess_" + tc], L = idx.games.filter(g => g.timeClass === tc).sort((a, b) => b.end - a.end)[0]; if (s && L) { const e = g => +(g.heroColor === "w" ? g.whiteElo : g.blackElo); say(`${tc}: chess.com says ${s.last.rating}, the app's latest game says ${e(L)}`); } }
  say(bad.length ? `\n${bad.length} mismatch${bad.length === 1 ? "" : "es"}:\n` + bad.join("\n") : "\nEverything matches."); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
