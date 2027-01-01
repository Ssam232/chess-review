// The saved reviews and the numbers built from them: every game complete, every move with a verdict and a reason.
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const F = path.join(__dirname, "..", "frontend"), R = path.join(F, "reviews");
globalThis.Chess = require(path.join(F, "lib/chess.js")).Chess; require(path.join(F, "analyzer.js")); require(path.join(F, "shared.js"));
if (!isMainThread) { // explain every move of some of the games again, the way the app does when it opens one
  const bad = []; let moves = 0;
  for (const file of workerData) { const D = JSON.parse(fs.readFileSync(path.join(R, file), "utf8")); Analyzer.reexplain(D);
    D.moves.forEach((m, i) => { moves++; const at = `${file} ply ${i + 1} ${m.san}: `;
      if (!m.cls) bad.push(at + "no verdict"); else if (!m.why || m.why.length < 9) bad.push(at + "no reason"); else if (/\bM\d|undefined|null|NaN/.test(m.why)) bad.push(at + m.why); }); }
  parentPort.postMessage({ bad, moves });
} else {
  const idx = JSON.parse(fs.readFileSync(path.join(R, "index.json"), "utf8")), games = idx.games.filter(g => g.file);
  test("every listed game has its review file, its own id and the right player side", () => {
    const ids = new Set(); for (const g of games) { assert.ok(fs.existsSync(path.join(R, g.file)), g.file); assert.ok(!ids.has(g.url), "listed twice: " + g.url); ids.add(g.url); assert.equal((g.heroColor === "w" ? g.white : g.black).toLowerCase(), idx.user.toLowerCase()); }
  });
  test("bullet, blitz and rapid come out the way chess.com labels them", () => { for (const g of games) assert.equal(Shared.timeClass(g.summary.timeControl), g.timeClass, g.url); });
  test("every move of every game has a verdict and a reason in words", async () => {
    const n = Math.max(1, Math.min(8, os.cpus().length)), parts = Array.from({ length: n }, (_, k) => games.filter((_, i) => i % n === k).map(g => g.file));
    const res = await Promise.all(parts.map(files => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: files }); w.on("message", ok); w.on("error", no); })));
    const bad = res.flatMap(r => r.bad); assert.deepEqual(bad.slice(0, 10), []); assert.ok(res.reduce((a, r) => a + r.moves, 0) > 1000);
  });
}
