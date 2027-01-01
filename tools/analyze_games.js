#!/usr/bin/env node
/* Background analyzer for Chess Game Review.

   Runs on a schedule (see .github/workflows/analyze.yml). It fetches the player's finished chess.com
   games, analyzes any that are new with Stockfish using the SAME analyzer the app uses, and saves:
     frontend/reviews/<game id>.json   the full review, opened by the app in one tap
     frontend/reviews/index.json       one line per game: summary for Progress, puzzles, and file name
   The app reads these files directly, so reviews are ready before you open it.

   Settings (environment variables):
     CHESS_USER      chess.com username                         (default Ssam232)
     BACKFILL_DAYS   how far back to look for games              (default 120)
     DEPTH           engine depth per position                   (default 18)
     MAX_MINUTES     stop starting new games after this long     (default 45; the next run carries on)
     STOCKFISH       engine command: a binary, or a .js engine run with node (default "stockfish")
     ENGINES         engines to run side by side                 (default: CPU count, at most 4)
     MOCK_GAMES      path to a JSON file shaped like a chess.com archive, for offline testing
     WATCH           1 = keep running: check chess.com every POLL_SECONDS and save each new review right away
     POLL_SECONDS    how often the watcher checks for new games  (default 15). Each check asks chess.com's per-time-control
                     lists (fresh within seconds of a game ending; unchanged ones answer "304 not modified", so it's cheap).
                     The monthly archive lags by up to an hour or more, so it's only a backstop every FULL_MINUTES (default 10).
     WATCH_MINUTES   how long one watcher runs before starting its replacement (default 340; GitHub stops jobs at 6 h)
     APP_URL         if set, the watcher also opens the Streamlit app every KEEPALIVE_MINUTES so it never sleeps
     KEEPALIVE_MINUTES                                           (default 60; Streamlit sleeps apps after 12 h)
*/
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { spawn, execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const FRONT = path.join(ROOT, "frontend"), OUT = path.join(FRONT, "reviews");
globalThis.Chess = require(path.join(FRONT, "lib/chess.js")).Chess;
require(path.join(FRONT, "analyzer.js"));
require(path.join(FRONT, "shared.js"));
const { Analyzer, Shared } = globalThis;

const USER = process.env.CHESS_USER || "Ssam232";
const DAYS = +(process.env.BACKFILL_DAYS || 120);
const DEPTH = +(process.env.DEPTH || 18);
const MAX_MS = +(process.env.MAX_MINUTES || 45) * 60e3;
const ENGINES = Math.max(1, Math.min(4, +(process.env.ENGINES || os.cpus().length || 2)));
const SF = process.env.STOCKFISH || "stockfish";
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);

// ---------------- engine: a UCI process with the same analyze() the browser engine has ----------------
class UciEngine {
  constructor() {
    const js = /\.m?js$/.test(SF);
    this.p = spawn(js ? process.execPath : SF, js ? [SF] : [], { stdio: ["pipe", "pipe", "ignore"] });
    this.buf = ""; this.cur = null; this.name = "Stockfish";
    this.p.stdout.on("data", d => {
      this.buf += d; let i;
      while ((i = this.buf.indexOf("\n")) >= 0) { const l = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); if (l && this.cur) this.cur(l); }
    });
  }
  post(c) { this.p.stdin.write(c + "\n"); }
  init() {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error("engine did not start")), 60e3);
      this.cur = l => {
        if (l.startsWith("id name ")) this.name = l.slice(8).replace(/^Stockfish ([\d.]+).*/, "Stockfish $1");
        if (l === "uciok") { this.post("setoption name Threads value 1"); this.post("setoption name Hash value 64"); this.post("isready"); }
        if (l === "readyok") { clearTimeout(t); this.cur = null; res(); }
      };
      this.post("uci");
    });
  }
  analyze(fen, depth, mpv, movetime) {
    return new Promise(res => {
      const best = {};
      this.cur = l => {
        if (l.startsWith("info") && l.includes(" pv ") && l.includes(" score ")) {
          if (/ (lowerbound|upperbound)/.test(l)) return;
          const k = +((l.match(/ multipv (\d+)/) || [0, 1])[1]), sm = l.match(/ score (cp|mate) (-?\d+)/); if (!sm) return;
          best[k] = { score: sm[1] === "cp" ? { cp: +sm[2] } : { mate: +sm[2] }, uci: l.split(" pv ")[1].trim().split(/\s+/) };
        } else if (l.startsWith("bestmove")) {
          this.cur = null; const out = Object.keys(best).sort((a, b) => a - b).map(k => best[k]);
          if (!out.length) out.push({ score: { cp: 0 }, uci: [l.split(" ")[1]] }); res(out);
        }
      };
      this.post(`setoption name MultiPV value ${mpv}`); this.post(`position fen ${fen}`);
      this.post(`go depth ${depth}${movetime ? ` movetime ${movetime}` : ""}`);
    });
  }
  kill() { try { this.post("quit"); } catch (e) { } setTimeout(() => { try { this.p.kill(); } catch (e) { } }, 300); }
}

// ---------------- chess.com ----------------
async function getJSON(url, tries = 4) {
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": `chess-review-bot/1.0 (personal game review for ${USER})` } });
      if (r.status === 404) throw Object.assign(new Error("not found"), { fatal: true });
      if (r.ok) return await r.json();
      log(`chess.com answered ${r.status}, retrying`);
    } catch (e) { if (e.fatal) throw e; log("network error:", e.message); }
    await new Promise(r => setTimeout(r, 3000 * (k + 1)));
  }
  throw new Error("chess.com could not be reached");
}
// chess.com's monthly archive is cached (often 30–60+ minutes behind). The per-time-control lists
// (/games/live/600/0 etc.) update within seconds and support ETags, so those are what the fast check uses.
const TCS = new Set(["600/0", "300/0", "60/0"]), ETAGS = {}, LIVE = {};
const tcKey = tc => { const m = String(tc || "").match(/^(\d+)(?:\+(\d+))?$/); return m ? `${m[1]}/${m[2] || 0}` : null; };
// Measured Jan 1 2027: once asked for, chess.com hands out the same copy of any list for 30 minutes (and can refill it
// from another copy that is itself old). Asking more often doesn't help, so this takes whichever of the lists is fresher.
// The month's PGN list is left alone on purpose: the app asks for it when you open it, and it's only fresh if nobody did before.
const MONTH_MS = +(process.env.MONTH_SECONDS || 60) * 1000; let lastMonth = 0;
function monthLists(now = new Date()) { // this month, and for its first day last month too (a game can end right at the turn)
  const ym = d => `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`, out = [ym(now)];
  if (now.getUTCDate() === 1) out.push(ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))));
  return out;
}
async function liveGames() {
  let changed = false; const out = [], lists = [...TCS].map(tc => "live/" + tc);
  if (Date.now() - lastMonth >= MONTH_MS) { lastMonth = Date.now(); lists.push(...monthLists()); }
  for (const list of lists) {
    const u = `https://api.chess.com/pub/player/${USER.toLowerCase()}/games/${list}`;
    try {
      const r = await fetch(u, { headers: { "User-Agent": `chess-review-bot/1.0 (personal game review for ${USER})`, ...(ETAGS[u] ? { "If-None-Match": ETAGS[u] } : {}) } });
      if (r.status === 304) { out.push(...(LIVE[u] || [])); continue; }
      if (!r.ok) { if (r.status === 404) LIVE[u] = []; continue; }
      const j = await r.json(); ETAGS[u] = r.headers.get("etag"); LIVE[u] = (j.games || []).slice(-25); changed = true; out.push(...LIVE[u]);
    } catch (e) { out.push(...(LIVE[u] || [])); }
  }
  return { games: out, changed };
}
async function recentGames(sinceSec) {
  if (process.env.MOCK_GAMES) return JSON.parse(fs.readFileSync(process.env.MOCK_GAMES, "utf8")).games;
  const { archives = [] } = await getJSON(`https://api.chess.com/pub/player/${USER.toLowerCase()}/games/archives`);
  const since = new Date(sinceSec * 1000), first = since.getUTCFullYear() * 12 + since.getUTCMonth();
  const months = archives.filter(u => { const m = u.match(/(\d{4})\/(\d{2})$/); return m && (+m[1]) * 12 + (+m[2] - 1) >= first; });
  const games = [];
  for (const u of months) games.push(...((await getJSON(u)).games || []));
  for (const g of games) { const k = g.rules === "chess" && g.time_class !== "daily" && tcKey(g.time_control); if (k) TCS.add(k); } // follow any time control he plays
  return games;
}

// ---------------- run ----------------
function readIndex() {
  try { return JSON.parse(fs.readFileSync(path.join(OUT, "index.json"), "utf8")); } catch (e) { return { user: USER, games: [] }; }
}
function writeIndex(idx) {
  idx.user = USER; idx.updated = new Date().toISOString();
  idx.games.sort((a, b) => b.end - a.end);
  const tmp = path.join(OUT, "index.json.tmp");
  fs.writeFileSync(tmp, JSON.stringify(idx)); fs.renameSync(tmp, path.join(OUT, "index.json"));
  // a tiny file the app checks every few seconds, so it only downloads the big index when something changed
  const g = idx.games[0] || {};
  fs.writeFileSync(path.join(OUT, "latest.json"), JSON.stringify({ updated: idx.updated, count: idx.games.length, newest: { gid: g.gid, file: g.file, end: g.end, white: g.white, black: g.black } }));
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
let POOL = null, DB = null;
async function engines() {
  if (POOL) return POOL;
  DB = JSON.parse(fs.readFileSync(path.join(FRONT, "data/openings.json"), "utf8"));
  POOL = [];
  for (let k = 0; k < ENGINES; k++) { const e = new UciEngine(); await e.init(); POOL.push(e); }
  log(`${POOL[0].name} × ${POOL.length}, depth ${DEPTH}`);
  return POOL;
}

// one check: find games we haven't analyzed yet and analyze them, newest first
const urlId = u => String(u || "").split("/").pop();
async function pass(sinceSec, deadline, fast) {
  // fast: only the fresh per-time-control lists, and nothing at all happens unless one of them changed
  let all;
  if (fast) { const r = await liveGames(); if (!r.changed) return 0; all = r.games; } else all = (await recentGames(sinceSec)).concat((await liveGames()).games);
  const fresh = idx => { const done = new Set(idx.games.flatMap(g => [g.id, urlId(g.url)])); return all
    .filter(g => (g.rules || "chess") === "chess" && g.pgn && (g.end_time || 0) >= sinceSec)
    .filter(g => [g.white && g.white.username, g.black && g.black.username].some(n => n && n.toLowerCase() === USER.toLowerCase()))
    .map(g => ({ ...g, id: String(g.uuid || urlId(g.url)) }))
    .filter(g => !done.has(g.id) && !done.has(urlId(g.url))); };
  if (fast && !fresh(readIndex()).length) return 0;
  sync(); // start from what's on GitHub, so two runs never fight over the index
  fs.mkdirSync(OUT, { recursive: true });
  const idx = readIndex();
  const seen = new Set();
  const todo = fresh(idx).filter(g => !seen.has(urlId(g.url)) && seen.add(urlId(g.url)))
    .sort((a, b) => b.end_time - a.end_time); // newest first, so your latest game is always ready first
  if (!todo.length) { if (!fs.existsSync(path.join(OUT, "index.json"))) writeIndex(idx); return 0; }
  log(`${USER}: ${todo.length} new game${todo.length === 1 ? "" : "s"} (${idx.games.length} already analyzed)`);
  const pool = await engines();
  let n = 0;
  for (const g of todo) {
    if (Date.now() > deadline) { log(`out of time; ${todo.length - n} left for the next run`); break; }
    const ts = Date.now();
    try {
      const game = Analyzer.parseGame(g.pgn);
      const D = await Analyzer.analyzeGame(game, pool, { depth: DEPTH, multipv: 2, openings: DB, movetime: 3000 }, () => { }, () => false);
      D.meta.engine = pool[0].name; D.meta.depth = DEPTH; D.meta.source = "background";
      const summary = Shared.summarize(D, USER), puzzles = Shared.gamePuzzles(D, USER);
      const hero = (g.white.username || "").toLowerCase() === USER.toLowerCase() ? "w" : "b";
      fs.writeFileSync(path.join(OUT, g.id + ".json"), JSON.stringify(D));
      idx.games.push({ id: g.id, gid: Shared.gameId(D), file: g.id + ".json", end: g.end_time, url: g.url || "", timeClass: g.time_class || "",
        heroColor: hero, white: g.white.username, black: g.black.username, whiteElo: g.white.rating, blackElo: g.black.rating, summary, puzzles });
      writeIndex(idx); n++;
      log(`✓ ${g.white.username} vs ${g.black.username} (${game.moves.length} plies) in ${((Date.now() - ts) / 1000).toFixed(0)}s · accuracy ${D.accuracy.join(" / ")}`);
      save(`Review ${g.white.username} vs ${g.black.username}`); // publish each game as soon as it's done
    } catch (e) {
      log(`✗ ${g.url}: ${e.message}`);
      idx.games.push({ id: g.id, end: g.end_time, url: g.url || "", failed: String(e.message).slice(0, 200) }); writeIndex(idx);
    }
  }
  return n;
}

// commit and push the reviews (on GitHub only). If that fails, line up with GitHub again: anything
// that didn't make it is simply missing from the index, so the next check analyzes it again.
const sh = c => execSync(c, { stdio: "inherit", shell: "/bin/bash" });
function sync() {
  if (!process.env.GITHUB_ACTIONS) return;
  try { sh("git rebase --abort >/dev/null 2>&1; git fetch -q origin main && git reset -q --hard origin/main"); } catch (e) { log("couldn't sync with GitHub:", e.message); }
}
function save(msg) {
  if (!process.env.GITHUB_ACTIONS) return;
  try {
    sh(`git add frontend/reviews && (git diff --cached --quiet || (git commit -q -m ${JSON.stringify(msg)} && (git pull -q --rebase && git push -q || (sleep 3 && git pull -q --rebase && git push -q))))`);
  } catch (e) { log("couldn't push this time; it gets redone on the next check"); sync(); }
}

// other runs of this workflow that are going right now (GitHub only)
const ME = +(process.env.GITHUB_RUN_ID || 0), EVENT = process.env.GITHUB_EVENT_NAME || "";
function otherRuns() {
  if (!process.env.GITHUB_ACTIONS) return [];
  try { return JSON.parse(execSync("gh run list --workflow analyze.yml --status in_progress --json databaseId,event --limit 20", { encoding: "utf8" })).filter(r => r.databaseId !== ME); }
  catch (e) { return []; }
}
// a newer run started by a code change or by hand takes over; the 30-minute safety-net runs never do
const supersededBy = () => otherRuns().find(r => r.databaseId > ME && r.event !== "schedule");

(async () => {
  const start = Date.now(), WATCH = process.env.WATCH === "1";
  const POLL = +(process.env.POLL_SECONDS || 15) * 1000, FULL = +(process.env.FULL_MINUTES || 10) * 60e3;
  const deadline = start + (WATCH ? +(process.env.WATCH_MINUTES || 340) * 60e3 : MAX_MS);
  if (WATCH) {
    if (EVENT === "schedule" && otherRuns().length) { log("The watcher is already running. Nothing to do."); return; }
    for (let k = 0; k < 24 && otherRuns().some(r => r.databaseId < ME); k++) { if (k === 0) log("waiting for the previous watcher to hand over"); await sleep(15000); }
  }
  if (WATCH) { const s = supersededBy(); if (s) { log(`a newer run (${s.databaseId}) is taking over`); shutdown(0); return; } }
  // first check looks back BACKFILL_DAYS, so anything missed while nothing was running gets picked up
  let n = await pass(Math.floor(Date.now() / 1000) - DAYS * 86400, deadline);
  if (!WATCH) { log(`done: ${n} new review${n === 1 ? "" : "s"}`); shutdown(0); return; }
  log(`watching ${USER}: checking chess.com every ${POLL / 1000}s`);
  // keep the Streamlit app awake: a real browser visit every KEEPALIVE_MINUTES
  const KA = +(process.env.KEEPALIVE_MINUTES || 60) * 60e3; let lastKA = Date.now();
  const keepAwake = () => { if (!process.env.APP_URL) return; lastKA = Date.now();
    try { execSync(`node ${JSON.stringify(path.join(__dirname, "keep_awake.js"))}`, { stdio: "inherit", timeout: 6 * 60e3 }); } catch (e) { log("keep-awake visit didn't confirm the app this time"); } };
  let lastFull = Date.now(), lastSup = Date.now();
  while (Date.now() + POLL < deadline) {
    await sleep(POLL);
    if (Date.now() - lastSup >= 60e3) { lastSup = Date.now(); const s = supersededBy(); if (s) { log(`a newer run (${s.databaseId}) took over`); shutdown(0); return; } }
    const full = Date.now() - lastFull >= FULL; if (full) lastFull = Date.now();
    try { await pass(Math.floor(Date.now() / 1000) - 2 * 86400, deadline, !full); }
    catch (e) { log("check failed, trying again next time:", e.message); }
    if (Date.now() - lastKA >= KA) keepAwake();
  }
  // GitHub ends jobs at 6 hours, so start the next watcher before this one stops
  if (process.env.GITHUB_ACTIONS) {
    try { execSync("gh workflow run analyze.yml --ref main", { stdio: "inherit" }); log("started the next watcher"); }
    catch (e) { log("couldn't start the next watcher; the 30-minute safety net will"); }
  }
  shutdown(0);
})().catch(e => { console.error(e); shutdown(1); });

function shutdown(code) { if (POOL) POOL.forEach(e => e.kill()); setTimeout(() => process.exit(code), 500); }
