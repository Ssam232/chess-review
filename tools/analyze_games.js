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
*/
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process");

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
async function recentGames(sinceSec) {
  if (process.env.MOCK_GAMES) return JSON.parse(fs.readFileSync(process.env.MOCK_GAMES, "utf8")).games;
  const { archives = [] } = await getJSON(`https://api.chess.com/pub/player/${USER.toLowerCase()}/games/archives`);
  const since = new Date(sinceSec * 1000), first = since.getUTCFullYear() * 12 + since.getUTCMonth();
  const months = archives.filter(u => { const m = u.match(/(\d{4})\/(\d{2})$/); return m && (+m[1]) * 12 + (+m[2] - 1) >= first; });
  const games = [];
  for (const u of months) games.push(...((await getJSON(u)).games || []));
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
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const idx = readIndex(), done = new Set(idx.games.map(g => g.id));
  const sinceSec = Math.floor(Date.now() / 1000) - DAYS * 86400;
  const all = await recentGames(sinceSec);
  const todo = all
    .filter(g => (g.rules || "chess") === "chess" && g.pgn && (g.end_time || 0) >= sinceSec)
    .filter(g => [g.white && g.white.username, g.black && g.black.username].some(n => n && n.toLowerCase() === USER.toLowerCase()))
    .map(g => ({ ...g, id: String(g.uuid || (g.url || "").split("/").pop()) }))
    .filter(g => !done.has(g.id))
    .sort((a, b) => b.end_time - a.end_time); // newest first, so your latest game is always ready first
  log(`${USER}: ${all.length} games in the window, ${idx.games.length} already analyzed, ${todo.length} to do`);
  if (!todo.length) { if (!fs.existsSync(path.join(OUT, "index.json"))) writeIndex(idx); return; }

  const DB = JSON.parse(fs.readFileSync(path.join(FRONT, "data/openings.json"), "utf8"));
  const pool = [];
  for (let k = 0; k < ENGINES; k++) { const e = new UciEngine(); await e.init(); pool.push(e); }
  log(`${pool[0].name} × ${pool.length}, depth ${DEPTH}`);

  let n = 0;
  for (const g of todo) {
    if (Date.now() - t0 > MAX_MS) { log(`time's up for this run; ${todo.length - n} games left for the next one`); break; }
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
    } catch (e) {
      log(`✗ ${g.url}: ${e.message}`);
      idx.games.push({ id: g.id, end: g.end_time, url: g.url || "", failed: String(e.message).slice(0, 200) }); writeIndex(idx);
    }
  }
  pool.forEach(e => e.kill());
  log(`done: ${n} new review${n === 1 ? "" : "s"}`);
  setTimeout(() => process.exit(0), 500);
})().catch(e => { console.error(e); process.exit(1); });
