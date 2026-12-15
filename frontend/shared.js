/* Logic shared by the browser app and the background analyzer (tools/analyze_games.js), so a game
   analyzed in either place gets the same id, the same summary and the same puzzles. */
(function (root) {
  const COACHV = 3;
  function gameId(d) {
    const s = (d.headers.White || "") + "|" + (d.headers.Black || "") + "|" + (d.headers.Date || "") + "|" + d.moves.map(m => m.uci).join(" ");
    let h1 = 0x811c9dc5, h2 = 0;
    for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0; h2 = (h2 * 31 + s.charCodeAt(i)) >>> 0; }
    return "g" + h1.toString(36) + h2.toString(36);
  }
  const pov = (sc, whiteToMove) => "mate" in sc ? { mate: whiteToMove ? sc.mate : -sc.mate } : { cp: whiteToMove ? sc.cp : -sc.cp };
  const parseEvalTxt = t => { if (/^-?M\d+/.test(t)) { const n = +t.replace(/[^\d]/g, ""); return { mate: t.startsWith("-") ? -n : n }; } const v = parseFloat(t); return { cp: isNaN(v) ? 0 : Math.round(v * 100) }; };
  // chess.com's buckets: estimated game length = base + 40 × increment
  function timeClass(tc) {
    tc = String(tc || "").trim(); if (!tc || tc === "-" || tc === "?") return "";
    if (tc.includes("/")) return "daily";
    const [b, i] = tc.split("+").map(Number); if (isNaN(b)) return "";
    const est = b + 40 * (i || 0); return est < 180 ? "bullet" : est < 600 ? "blitz" : "rapid";
  }
  const heroTest = hero => n => !!n && !!hero && n.toLowerCase() === hero.toLowerCase();

  // the compact record used by Progress and the game log
  function summarize(d, hero) {
    const A = root.Analyzer; if (A && d.lines && d.fens) A.reexplain(d);
    const isHero = heroTest(hero), h = d.headers, hc = isHero(h.White) ? "w" : isHero(h.Black) ? "b" : null;
    const op = (d.openings || []).filter(o => o.opening).slice(-1)[0];
    const km = d.moves.map((m, i) => ({ m, i })).filter(({ m }) => ["brilliant", "great", "mistake", "blunder", "miss"].includes(m.cls))
      .map(({ m, i }) => ({ ply: i + 1, move: `${Math.floor(i / 2) + 1}${i % 2 ? "..." : "."} ${m.san}`, side: m.white ? "w" : "b", cls: m.cls, best: m.best_san, evalBefore: d.evals[i].txt, evalAfter: m.eval_after, why: (m.why || "").slice(0, 300) })).slice(0, 16);
    const res = h.Result === "1-0" ? "w" : h.Result === "0-1" ? "b" : h.Result === "1/2-1/2" ? "d" : null;
    return {
      white: h.White || "", black: h.Black || "", whiteElo: h.WhiteElo || "", blackElo: h.BlackElo || "", result: h.Result || "*", termination: h.Termination || "",
      date: h.Date || "", timeControl: h.TimeControl || "", timeClass: timeClass(h.TimeControl), link: /^https:\/\//.test(h.Link || "") ? h.Link.replace(/(\?|action=).*$/, "") : "", coachV: COACHV,
      hero: hc ? hero : "", heroColor: hc, heroResult: hc && res ? (res === "d" ? "draw" : res === hc ? "win" : "loss") : "",
      eco: op ? op.opening.eco : "", opening: op ? op.opening.name : "", leftTheoryPly: d.theory ? d.theory.ply + 1 : null,
      plies: d.moves.length, accuracy: d.accuracy, phases: d.phases, phaseStart: d.phase_start, counts: d.counts, keyMoments: km,
      engine: (d.meta && d.meta.engine) || "", depth: (d.meta && d.meta.depth) || null, analyzedAt: (d.meta && d.meta.analyzedAt) || "", loggedAt: new Date().toISOString(),
      pgn: (d.pgn || "").slice(0, 20000)
    };
  }

  // puzzles from one game: your mistakes to fix, missed mates, and your opponent's mistakes you didn't punish
  function gamePuzzles(D, hero) {
    const out = [], isHero = heroTest(hero);
    if (!D || !D.moves || !D.lines) return out;
    const H = D.headers;
    const hs = isHero(H.White) && !isHero(H.Black) ? 0 : isHero(H.Black) && !isHero(H.White) ? 1 : null; if (hs === null) return out;
    const w0 = D.fens[0].split(" ")[1] === "w", sideOf = i => ((i % 2 === 0) === w0) ? 0 : 1, opp = hs === 0 ? H.Black : H.White;
    const lineScore = l => l.score || parseEvalTxt(l.eval), gid = gameId(D);
    D.moves.forEach((m, i) => {
      const mk = (fi, kind, prompt) => {
        const L = D.lines[fi]; if (!L || !L[0] || !L[0].uci || !L[0].uci.length) return;
        const fen = D.fens[fi], wtm = fen.split(" ")[1] === "w";
        out.push({ id: "g:" + gid + ":" + fi, src: kind, game: `vs ${opp}`, fen, side: wtm ? "w" : "b", best: L[0].uci[0], line: L[0].uci, lineSan: L[0].san,
          score: pov(lineScore(L[0]), wtm), alts: L.map(l => ({ uci: l.uci[0], score: pov(lineScore(l), wtm) })), prompt,
          title: kind === "fix" ? "Fix your mistake" : kind === "mate" ? "Find the checkmate" : "Punish it", theme: kind === "fix" ? "From your games" : kind === "mate" ? "Missed checkmates" : "Punish mistakes", strict: kind === "mate", date: H.Date || "" });
      };
      const mateFor = (sc, s) => sc && "mate" in sc && sc.mate !== 0 && ((sc.mate > 0) === (s === 0)) ? Math.abs(sc.mate) : null;
      if (sideOf(i) === hs && D.lines[i] && D.lines[i][0]) {
        const L = D.lines[i][0], n = mateFor(lineScore(L), hs), after = D.evals[i + 1] && D.evals[i + 1].raw;
        if (n && n <= 3 && m.uci !== L.uci[0] && !(after && after.mate === 0) && !(mateFor(after, hs) && mateFor(after, hs) <= n - 1))
          mk(i, "mate", `In your game vs ${opp}, you had checkmate in ${n === 1 ? "one" : n} here but played ${m.san}. Find the mate!`);
      }
      if (sideOf(i) === hs && ["mistake", "blunder", "miss"].includes(m.cls))
        mk(i, "fix", `In your game vs ${opp}, you played ${m.san} here (${m.cls}). Find a better move.`);
      if (sideOf(i) !== hs && ["mistake", "blunder"].includes(m.cls) && D.moves[i + 1] && ["inaccuracy", "mistake", "blunder", "miss"].includes(D.moves[i + 1].cls))
        mk(i + 1, "punish", `${opp} just played ${m.san}, a ${m.cls}, and you missed the punishment. Find it now!`);
    });
    return out;
  }

  root.Shared = { COACHV, gameId, summarize, timeClass, gamePuzzles, pov, parseEvalTxt };
})(typeof globalThis !== "undefined" ? globalThis : this);
