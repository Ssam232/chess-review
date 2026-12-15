/* Puzzles + Openings modes for Game Review. Uses globals from the main script:
   drawBoard, animFor, snd, iconSVG, esc, isHero, libEntries, gameId, SFEngine, ENGINE, flipped, curPieces, render, tab, PHNAME, COLORS, Analyzer, Chess */
(function () {
  const T = window.TRAINING || { drills: [], lessons: [] };
  let MODE = "review";
  window.currentMode = () => MODE;

  // ================= mode switching =================
  const right = document.querySelector(".right"), app = document.querySelector(".app");
  function setMode(m) {
    if (typeof analyzing !== "undefined" && analyzing) return;
    MODE = m; INPUT = null; SEL = null; stopAnim();
    for (const k of ["review", "puzzles", "learn"]) { right.classList.toggle("mode-" + k, k === m); app.classList.toggle("mode-" + k, k === m); }
    document.querySelectorAll(".modebar button, #tabbar button[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    document.documentElement.classList.toggle("m-noNav", m !== "review");
    if (window.PLATFORM && PLATFORM.isPhone) window.scrollTo({ top: 0, behavior: "smooth" });
    document.getElementById("puzzlePanel").hidden = m !== "puzzles";
    document.getElementById("learnPanel").hidden = m !== "learn";
    if (m === "review") { prevPly = null; window._noanim = true; render(); }
    if (typeof size === "function") size();
    if (m === "puzzles") openPuzzles();
    if (m === "learn") openLessons();
    try { localStorage.setItem("gr-mode", m); } catch (e) { }
  }
  document.querySelectorAll(".modebar button, #tabbar button[data-mode]").forEach(b => b.onclick = () => setMode(b.dataset.mode));

  // ================= board input (click-click or drag) =================
  let INPUT = null, SEL = null, downSq = null;
  const svg = document.getElementById("board");
  function sqAt(e) {
    const r = svg.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * 360, y = (e.clientY - r.top) / r.height * 360;
    if (x < 0 || y < 0 || x >= 360 || y >= 360) return null;
    const f = Math.floor(x / 45), rr = Math.floor(y / 45);
    return flipped ? "abcdefgh"[7 - f] + (rr + 1) : "abcdefgh"[f] + (8 - rr);
  }
  function legalFrom(sq) { const c = new Chess(INPUT.fen); return c.moves({ square: sq, verbose: true }); }
  function tryMove(from, to) {
    const mv = legalFrom(from).find(m => m.to === to); if (!mv) return false;
    const uci = from + to + (mv.flags.includes("p") ? "q" : "");
    SEL = null; const cb = INPUT.onMove; INPUT = null; svg.classList.remove("inputting"); cb(uci); return true;
  }
  svg.addEventListener("pointerdown", e => {
    if (!INPUT) return; const sq = sqAt(e); if (!sq) return; e.preventDefault();
    const c = new Chess(INPUT.fen), p = c.get(sq);
    if (SEL && SEL !== sq && tryMove(SEL, sq)) return;
    if (p && p.color === c.turn()) { SEL = sq; downSq = sq; overlay(); } else { SEL = null; overlay(); }
  });
  svg.addEventListener("pointerup", e => { if (!INPUT || !downSq) return; const sq = sqAt(e); const from = downSq; downSq = null; if (sq && sq !== from) tryMove(from, sq); });
  function overlay(extra) {
    const hl = document.getElementById("lyHl"), top = document.getElementById("lyTop"); if (!hl || !top) return;
    let under = "", s = "";
    if (SEL && INPUT) {
      const [x, y] = sqXY(SEL); under = `<rect class="ov" x="${x}" y="${y}" width="45" height="45" fill="#ffff33" fill-opacity=".45"/>`;
      for (const m of legalFrom(SEL)) { const [tx, ty] = sqXY(m.to);
        s += m.captured ? `<circle class="ov" cx="${tx + 22.5}" cy="${ty + 22.5}" r="20" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="4"/>` : `<circle class="ov" cx="${tx + 22.5}" cy="${ty + 22.5}" r="7" fill="rgba(0,0,0,.22)"/>`; }
    }
    if (extra) s += extra;
    if (hl.innerHTML !== under) hl.innerHTML = under;
    top.innerHTML = s;
  }
  function waitInput(fen, onMove) { INPUT = { fen, onMove }; SEL = null; svg.classList.add("inputting"); overlay(); }
  function shake() { const b = document.getElementById("board"); b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); }
  function badge(sq, cls) { const [x, y] = sqXY(sq); return `<g class="ov ov-top" transform="translate(${x + 31},${y - 5})"><g class="badge">${iconSVG(cls, 19)}</g></g>`; }
  function bars(top, bot) { document.getElementById("ptop").innerHTML = top; document.getElementById("pbot").innerHTML = bot; }
  function sideBar(color, label) { return `<div class="avatar ${color}">${color === "w" ? "W" : "B"}</div><span class="pname">${esc(label)}</span>`; }
  let animTimer = null; function stopAnim() { clearTimeout(animTimer); animTimer = null; }
  function playMoves(fen, ucis, done, delay = 650) { // animate a sequence of uci moves from fen
    stopAnim(); let f = fen, k = 0;
    const step = () => { if (k >= ucis.length) { done && done(f); return; }
      const c = new Chess(f), u = ucis[k], mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); if (!mv) { done && done(f); return; }
      drawBoard(c.fen(), u, null, null, animFor(u, f, false)); snd(mv.san.includes("#") ? "end" : mv.san.includes("+") ? "check" : mv.captured ? "capture" : "move");
      f = c.fen(); k++; animTimer = setTimeout(step, delay); };
    step();
  }
  async function engine() { if (!ENGINE) ENGINE = new SFEngine(); await ENGINE.init(); return ENGINE; }
  const pov = (sc, whiteToMove) => "mate" in sc ? { mate: whiteToMove ? sc.mate : -sc.mate } : { cp: whiteToMove ? sc.cp : -sc.cp };
  const winOf = s => "mate" in s ? (s.mate > 0 ? 100 : s.mate < 0 ? 0 : 50) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1);
  const parseEvalTxt = t => { if (/^-?M\d+/.test(t)) { const n = +t.replace(/[^\d]/g, ""); return { mate: t.startsWith("-") ? -n : n }; } const v = parseFloat(t); return { cp: isNaN(v) ? 0 : Math.round(v * 100) }; };

  // ================= PUZZLES =================
  const PZKEY = "gr-pz", DAY = 864e5, BOXES = [0, 1, 3, 7, 16, 35];
  const pzLoad = () => { try { return JSON.parse(localStorage.getItem(PZKEY) || "{}"); } catch (e) { return {}; } };
  const pzSave = s => { try { localStorage.setItem(PZKEY, JSON.stringify(s)); } catch (e) { } };
  function buildPuzzles() {
    const list = [], seen = new Set(), key = f => f.split(" ").slice(0, 4).join(" ");
    for (const x of libEntries()) {
      const D = x.D; if (!D || !D.moves || !D.lines) continue; const H = D.headers;
      const hs = isHero(H.White) && !isHero(H.Black) ? 0 : isHero(H.Black) && !isHero(H.White) ? 1 : null; if (hs === null) continue;
      const w0 = D.fens[0].split(" ")[1] === "w", sideOf = i => ((i % 2 === 0) === w0) ? 0 : 1, opp = hs === 0 ? H.Black : H.White;
      const lineScore = l => l.score || parseEvalTxt(l.eval);
      D.moves.forEach((m, i) => {
        const mk = (fi, kind, prompt) => { const L = D.lines[fi]; if (!L || !L[0] || !L[0].uci || !L[0].uci.length) return; const fen = D.fens[fi]; if (seen.has(key(fen))) return; seen.add(key(fen));
          const wtm = fen.split(" ")[1] === "w";
          list.push({ id: "g:" + gameId(D) + ":" + fi, src: kind, game: `vs ${opp}`, fen, side: wtm ? "w" : "b", best: L[0].uci[0], line: L[0].uci, lineSan: L[0].san,
            score: pov(lineScore(L[0]), wtm), alts: L.map(l => ({ uci: l.uci[0], score: pov(lineScore(l), wtm) })), prompt,
            title: kind === "fix" ? "Fix your mistake" : kind === "mate" ? "Find the checkmate" : "Punish it", theme: kind === "fix" ? "From your games" : kind === "mate" ? "Missed checkmates" : "Punish mistakes", strict: kind === "mate", date: H.Date || "" }); };
        const mateFor = (sc, s) => sc && "mate" in sc && sc.mate !== 0 && ((sc.mate > 0) === (s === 0)) ? Math.abs(sc.mate) : null;
        if (sideOf(i) === hs && D.lines[i] && D.lines[i][0]) {
          const L = D.lines[i][0], n = mateFor(lineScore(L), hs), after = D.evals[i + 1] && D.evals[i + 1].raw;
          if (n && n <= 3 && m.uci !== L.uci[0] && !(after && after.mate === 0) && !(mateFor(after, hs) && mateFor(after, hs) <= n - 1))
            mk(i, "mate", `In your game vs ${opp}, you had checkmate in ${n === 1 ? "one" : n} here but played ${m.san}. Find the mate!`);
        }
        if (sideOf(i) === hs && ["mistake", "blunder", "miss"].includes(m.cls))
          mk(i, "fix", `In your game ${`vs ${opp}`}, you played ${m.san} here (${m.cls}). Find a better move.`);
        if (sideOf(i) !== hs && ["mistake", "blunder"].includes(m.cls) && D.moves[i + 1] && ["inaccuracy", "mistake", "blunder", "miss"].includes(D.moves[i + 1].cls))
          mk(i + 1, "punish", `${opp} just played ${m.san}, a ${m.cls}, and you missed the punishment. Find it now!`);
      });
    }
    for (const d of T.drills) { if (seen.has(key(d.fen))) continue; seen.add(key(d.fen));
      list.push({ id: "d:" + d.id, src: "drill", theme: d.theme, title: d.title, fen: d.fen, side: d.side, kind: d.kind, limit: d.limit, best: d.best, line: null, lineSan: d.line, score: d.score, strict: d.strict, prompt: d.prompt, explain: d.explain }); }
    return list;
  }
  let PZ = { skipped: new Set(), list: [], cur: null, filter: "due", tries: 0, failed: false, done: false, mateMoves: 0, hints: 0, streak: 0 };
  function queue() {
    const st = pzLoad(), now = Date.now();
    let L = PZ.list.filter(p => PZ.filter === "games" ? p.src !== "drill" : PZ.filter === "themes" ? p.src === "drill" : true);
    if (PZ.filter === "due") L = L.filter(p => !st[p.id] || st[p.id].due <= now);
    const rank = p => { const s = st[p.id]; if (s) return s.due; return now + (p.src === "drill" ? 2 : 1); };
    return L.sort((a, b) => rank(a) - rank(b));
  }
  function stats() {
    const st = pzLoad(), vals = Object.values(st), now = Date.now();
    const attempted = vals.length, firstTry = vals.filter(v => v.first === true).length;
    const due = PZ.list.filter(p => !st[p.id] || st[p.id].due <= now).length;
    return { attempted, firstTry, due, total: PZ.list.length };
  }
  window.puzzleStats = () => { if (!PZ.list.length) PZ.list = buildPuzzles(); return stats(); };
  function record(p, solvedFirstTry) {
    const st = pzLoad(), s = st[p.id] || { box: 0, ok: 0, bad: 0 };
    if (s.first === undefined) s.first = solvedFirstTry;
    if (solvedFirstTry) { s.box = Math.min(s.box + 1, BOXES.length - 1); s.ok++; s.due = Date.now() + BOXES[s.box] * DAY; }
    else { s.box = 0; s.bad++; s.due = Date.now() + 10 * 60e3; }
    s.last = Date.now(); st[p.id] = s; pzSave(st);
  }
  function openPuzzles() { PZ.list = buildPuzzles(); renderPZShell(); nextPuzzle(); }
  function renderPZShell() {
    const el = document.getElementById("puzzlePanel"), s = stats();
    const f = (k, l) => `<button data-f="${k}" class="${PZ.filter === k ? "on" : ""}">${l}</button>`;
    el.innerHTML = `<div class="pz-filters">${f("due", `Due (${s.due})`)}${f("games", "My games")}${f("themes", "Themes")}${f("all", "All")}</div>
      <div class="pz-card" id="pzCard"></div>
      <div class="pz-stats" id="pzStats"></div>`;
    el.querySelectorAll(".pz-filters button").forEach(b => b.onclick = () => { PZ.filter = b.dataset.f; PZ.skipped.clear(); renderPZShell(); nextPuzzle(); });
    updStats();
  }
  let lastStreak = 0;
  function updStats() { const s = stats(), el = document.getElementById("pzStats"); if (!el) return;
    const was = {}; el.querySelectorAll("[data-n]").forEach(x => was[x.dataset.n] = x.textContent);
    const n = (k, v) => `<b data-n="${k}" data-v="${v}">${was[k] === undefined ? v : was[k]}</b>`;
    el.innerHTML = `<span>${n("total", s.total)} puzzles in your deck</span><span>${n("due", s.due)} due</span><span>Solved first try: ${n("pct", (s.attempted ? Math.round(s.firstTry / s.attempted * 100) : 0) + "%")} of ${s.attempted}</span>${PZ.streak > 1 ? `<span class="pz-streak">🔥 ${PZ.streak} in a row</span>` : ""}`;
    el.querySelectorAll("[data-n]").forEach(x => FX.num(x, x.dataset.v));
    if (PZ.streak > lastStreak && PZ.streak % 5 === 0) FX.confetti(document.getElementById("pzFb"), ["#81b64c", "#f7c045", "#5c8bb0", "#1baca6", "#ffffff"]);
    lastStreak = PZ.streak; }
  function nextPuzzle(specific) {
    let q = queue().filter(x => !PZ.skipped.has(x.id));
    if (!q.length && PZ.skipped.size) { PZ.skipped.clear(); q = queue(); }
    const p = specific || q.find(x => !PZ.cur || x.id !== PZ.cur.id) || q[0];
    const card = document.getElementById("pzCard");
    if (!p) {
      const st = pzLoad(), next = Math.min(...PZ.list.map(x => (st[x.id] || {}).due || Infinity));
      card.innerHTML = `<div class="pz-title">All caught up! 🎉</div><p class="pz-prompt">${PZ.filter === "due" ? `Nothing is due right now${isFinite(next) ? `. The next puzzle is due ${new Date(next).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}. Review more games to grow your deck.` : "No puzzles here yet. Review a game you played to create some."}</p>
        ${PZ.filter === "due" ? `<button class="green" id="pzAnyway">Practice anyway</button>` : ""}`;
      const a = document.getElementById("pzAnyway"); if (a) a.onclick = () => { PZ.filter = "all"; renderPZShell(); nextPuzzle(); };
      INPUT = null; return;
    }
    PZ.cur = p; PZ.tries = 0; PZ.failed = false; PZ.done = false; PZ.mateMoves = 0; PZ.hints = 0; PZ.fen = p.fen;
    flipped = p.side === "b";
    drawBoard(p.fen, null, null, null, null);
    const toMove = p.side === "w" ? "White" : "Black";
    bars(sideBar(p.side === "w" ? "b" : "w", "Opponent"), sideBar(p.side, `You (${toMove} to move)`));
    card.innerHTML = `<div class="pz-chip">${esc(p.src === "drill" ? p.theme : p.theme + " · " + p.game)}</div>
      <div class="pz-title">${esc(p.title)}</div><p class="pz-prompt">${hz(esc(p.prompt))}</p>
      ${p.kind === "mate" ? `<div class="pz-moves" id="pzMoves">Moves used: 0 / ${p.limit}</div>` : ""}
      <div class="pz-fb" id="pzFb"><span class="pz-turn"><i class="${p.side}"></i>${toMove} to move</span></div>
      <div class="pz-btns"><button id="pzHint">Hint</button><button id="pzSol">Show solution</button><button id="pzSkip">Skip</button><button class="green" id="pzNext" hidden>Next puzzle →</button></div>`;
    document.getElementById("pzHint").onclick = hint; document.getElementById("pzSol").onclick = () => solution(true);
    document.getElementById("pzSkip").onclick = () => { stopAnim(); PZ.skipped.add(p.id); nextPuzzle(); }; document.getElementById("pzNext").onclick = () => { PZ.skipped.add(p.id); nextPuzzle(); };
    card.classList.remove("pz-in"); void card.offsetWidth; card.classList.add("pz-in");
    waitInput(p.fen, onPuzzleMove);
  }
  function fb(html, cls) { const el = document.getElementById("pzFb"); if (!el) return; el.className = "pz-fb " + (cls || ""); el.innerHTML = hz(html); el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }
  async function onPuzzleMove(uci) {
    const p = PZ.cur, fen = PZ.fen, c = new Chess(fen), mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" });
    drawBoard(c.fen(), uci, null, null, animFor(uci, fen, false)); snd(mv.captured ? "capture" : mv.san.includes("+") ? "check" : "move");
    if (p.kind === "mate") return mateStep(c, uci, mv);
    // judge the move
    let ok = uci === p.best, note = "";
    if (!ok) {
      if (c.in_checkmate()) ok = true;
      else {
        let sc = null; const alt = (p.alts || []).find(a => a.uci === uci); if (alt) sc = alt.score;
        if (!sc) { fb(`<span class="pz-wait fx-shimmer">Checking ${esc(mv.san)}…</span>`); try { const E = await engine(); const r = await E.analyze(c.fen(), 14, 1); sc = r[0].score; sc = "mate" in sc ? { mate: -sc.mate } : { cp: -sc.cp }; } catch (e) { sc = null; } }
        if (sc) {
          if ("mate" in p.score && p.score.mate > 0) ok = "mate" in sc && sc.mate > 0 && (!p.strict || sc.mate + 1 <= p.score.mate + 0);
          else ok = winOf(p.score) - winOf(sc) <= 5;
          if (!ok) note = "mate" in sc && sc.mate < 0 ? "That allows a forced checkmate against you." : winOf(sc) < winOf(p.score) - 30 ? "That gives away too much." : "Close, but there's something stronger.";
          if (ok && uci !== p.best) note = `That works too! The engine's top choice was ${(() => new Chess(fen).move({ from: p.best.slice(0, 2), to: p.best.slice(2, 4), promotion: p.best[4] || "q" }).san)()}.`;
        }
      }
    }
    if (ok) {
      PZ.done = true; const first = PZ.tries === 0 && !PZ.failed && PZ.hints === 0; record(p, first); PZ.streak = first ? PZ.streak + 1 : 0;
      overlay(badge(uci.slice(2, 4), "best")); snd("good");
      const why = p.explain || Analyzer.whyBest(fen, p.line || [p.best]) || "";
      fb(`${FX.CHECK}<b class="ok">${first ? "Correct!" : "Got it!"}</b> ${esc(note)} ${esc(why)}${(p.lineSan && p.lineSan.length > 1) ? `<div class="pz-line">Line: ${lineWords(p.lineSan, 3)} <button class="ghostbtn" id="pzPlay">Play it out</button></div>` : ""}`, "good");
      const pl = document.getElementById("pzPlay"); if (pl) pl.onclick = () => playMoves(fen, p.line || [p.best]);
      document.getElementById("pzNext").hidden = false; document.getElementById("pzSkip").hidden = true; document.getElementById("pzHint").hidden = true; document.getElementById("pzSol").hidden = true;
      updStats();
    } else {
      PZ.tries++; if (PZ.tries === 1 && !PZ.failed) { record(p, false); PZ.failed = true; PZ.streak = 0; }
      overlay(badge(uci.slice(2, 4), "blunder")); shake(); snd("bad");
      fb(`<b class="bad">Not quite.</b> ${esc(note || "Try again.")} ${PZ.tries >= 2 ? "Stuck? Use a hint or show the solution." : ""}`, "bad");
      animTimer = setTimeout(() => { drawBoard(fen, null, null, null, animFor(uci, fen, true)); waitInput(fen, onPuzzleMove); }, 900);
      updStats();
    }
  }
  async function mateStep(c, uci, mv) {
    const p = PZ.cur; PZ.mateMoves++; const mm = document.getElementById("pzMoves"); if (mm) mm.textContent = `Moves used: ${PZ.mateMoves} / ${p.limit}`;
    if (c.in_checkmate()) { PZ.done = true; record(p, !PZ.failed); PZ.streak++; overlay(badge(uci.slice(2, 4), "best")); snd("end");
      fb(`${FX.CHECK}<b class="ok">Checkmate in ${PZ.mateMoves}!</b> ${esc(p.explain)}`, "good"); document.getElementById("pzNext").hidden = false; document.getElementById("pzSkip").hidden = true; document.getElementById("pzHint").hidden = true; document.getElementById("pzSol").hidden = true; updStats(); return; }
    const fail = msg => { if (!PZ.failed) { record(p, false); PZ.failed = true; PZ.streak = 0; } shake(); snd("bad"); fb(`<b class="bad">${msg}</b> <button class="ghostbtn" id="pzRetry">Try again</button>`, "bad");
      document.getElementById("pzRetry").onclick = () => nextPuzzle(p); updStats(); };
    if (c.in_stalemate()) return fail("Stalemate. That's a draw! Always leave the king a square to move.");
    if (c.insufficient_material()) return fail("Not enough pieces left to checkmate.");
    if (PZ.mateMoves >= p.limit) return fail(`Out of moves (${p.limit}). Push the king to the edge faster.`);
    fb(`<span class="pz-wait fx-shimmer">Thinking…</span>`);
    let r; try { const E = await engine(); r = await E.analyze(c.fen(), 10, 1); } catch (e) { fb("Engine unavailable."); return; }
    const reply = r[0].uci[0], f0 = c.fen(); const c2 = new Chess(f0); c2.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] || "q" });
    animTimer = setTimeout(() => { drawBoard(c2.fen(), reply, null, null, animFor(reply, f0, false)); snd("move"); PZ.fen = c2.fen();
      if (c2.insufficient_material()) { fail(`Oops, the ${p.id === "mate-rook" ? "rook" : "queen"} got taken. Keep it out of the king's reach, or protect it with your king.`); return; }
      fb(`<span class="pz-turn"><i class="${p.side}"></i>Your move</span>`); waitInput(c2.fen(), onPuzzleMove); }, 350);
  }
  function hint() {
    const p = PZ.cur; if (!p || PZ.done) return; PZ.hints++;
    let best = p.best;
    if (p.kind === "mate") { fb("Use the queen (or rook) to take squares away, a knight's move from the king. Don't give check unless it helps.", ""); return; }
    const [x, y] = sqXY(best.slice(0, 2));
    if (PZ.hints === 1) { overlay(`<rect class="ov hintsq" x="${x + 2}" y="${y + 2}" width="41" height="41" fill="none" stroke="#81b64c" stroke-width="4" rx="4"/>`); const pc = new Chess(PZ.fen).get(best.slice(0, 2));
      fb(`Hint: look at your <b>${{ p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }[pc.type]}</b>.`, ""); }
    else { overlay(`<g class="ov arrowg">${arrow(best.slice(0, 2), best.slice(2, 4), "#81b64c", .9)}</g>`); fb("Hint: follow the arrow.", ""); }
  }
  function solution() {
    const p = PZ.cur; if (!p) return; if (!PZ.failed && !PZ.done) { record(p, false); PZ.failed = true; PZ.streak = 0; }
    INPUT = null; PZ.done = true; updStats();
    if (p.kind === "mate") { fb(`<b>How to do it:</b> ${esc(p.explain)}`, ""); }
    else { const why = p.explain || Analyzer.whyBest(p.fen, p.line || [p.best]) || "";
      fb(`<b>Solution:</b> ${p.lineSan && p.lineSan.length ? lineWords(p.lineSan, 3) : esc(p.best)}. ${esc(why)} <span class="pz-sub">This one will come back soon.</span>`, "");
      playMoves(p.fen, (p.line || [p.best]).slice(0, 5)); }
    document.getElementById("pzNext").hidden = false; document.getElementById("pzSkip").hidden = true; document.getElementById("pzHint").hidden = true; document.getElementById("pzSol").hidden = true;
  }

  // ================= OPENINGS (Learn) =================
  const LKEY = "gr-lessons"; const lLoad = () => { try { return JSON.parse(localStorage.getItem(LKEY) || "{}"); } catch (e) { return {}; } };
  let LS = { lesson: null, line: "main", k: 0, practice: false, wrong: 0 };
  function lineMoves(l, line) { if (line === "main") return l.main; const b = l.branches[+line]; return l.main.slice(0, b.start).concat(b.moves); }
  function fenAt(moves, k) { const c = new Chess(); for (let i = 0; i < k; i++) c.move({ from: moves[i].uci.slice(0, 2), to: moves[i].uci.slice(2, 4), promotion: moves[i].uci[4] || "q" }); return c.fen(); }
  function openLessons() { LS.lesson = null; renderLessonList(); flipped = false; drawBoard(new Chess().fen(), null, null, null, null); bars(sideBar("b", "Black"), sideBar("w", "White")); }
  function renderLessonList() {
    const el = document.getElementById("learnPanel"), done = lLoad();
    const card = l => { const d = done[l.id] || {}, n = Object.keys(d).length, total = 1 + l.branches.length;
      return `<div class="ls-card" data-id="${l.id}"><div class="ls-top"><span class="ls-side ${l.side}">${l.side === "w" ? "As White" : "As Black"}</span>${n ? `<span class="ls-done">${n}/${total} lines practiced</span>` : ""}</div>
        <div class="ls-name">${esc(l.title)}</div><div class="ls-tag">${esc(l.tag)}</div></div>`; };
    el.innerHTML = `<div class="ls-intro"><b>High-yield openings</b> for when your brain is tired. Watch a line with a short reason for every move, then practice it on the board.</div>
      <div class="ls-group">For White</div>${T.lessons.filter(l => l.side === "w").map(card).join("")}
      <div class="ls-group">For Black</div>${T.lessons.filter(l => l.side === "b").map(card).join("")}`;
    el.querySelectorAll(".ls-card").forEach(c => c.onclick = () => openLesson(T.lessons.find(l => l.id === c.dataset.id)));
  }
  function openLesson(l) { LS = { lesson: l, line: "main", k: 0, practice: false, wrong: 0 }; flipped = l.side === "b"; renderLesson(true); }
  function renderLesson(fresh) {
    const l = LS.lesson, el = document.getElementById("learnPanel"), moves = lineMoves(l, LS.line), done = lLoad()[l.id] || {};
    const chips = [`<button data-line="main" class="${LS.line === "main" ? "on" : ""}">Main line${done.main ? " ✓" : ""}</button>`].concat(l.branches.map((b, i) => `<button data-line="${i}" class="${LS.line === String(i) ? "on" : ""}">${esc(b.name)}${done["b" + i] ? " ✓" : ""}</button>`)).join("");
    const strip = moves.map((m, i) => `${i % 2 === 0 ? `<span class="ls-num ${i >= LS.k && LS.practice ? "hidden" : ""}">${i / 2 + 1}.</span>` : ""}<span class="ls-mv ${i === LS.k - 1 ? "on" : ""} ${i >= LS.k && LS.practice ? "hidden" : ""}" data-k="${i + 1}">${esc(m.san)}</span>`).join(" ");
    const cur = LS.k > 0 ? moves[LS.k - 1] : null;
    const youSide = l.side, nextIsYou = LS.k < moves.length && ((LS.k % 2 === 0) === (youSide === "w"));
    el.innerHTML = `<button class="ls-back" id="lsBack">← All openings</button>
      <div class="ls-name big">${esc(l.title)} <span class="ls-side ${l.side}">${l.side === "w" ? "As White" : "As Black"}</span></div>
      ${fresh || LS.k === 0 ? `<p class="ls-idea">${hz(esc(l.idea))}</p>` : ""}
      <div class="ls-chips">${chips}</div>
      <div class="ls-note ${LS.practice ? "practice" : ""}" id="lsNote">${LS.practice ? practiceText(moves, nextIsYou) : cur ? `<b>${hz(`${Math.ceil(LS.k / 2)}${LS.k % 2 ? "." : "..."} ${esc(cur.san)}`)}</b> ${hz(esc(cur.note || (LS.k % 2 === (youSide === "w" ? 0 : 1) ? "Your opponent's move." : "")))}` : "Press ▶ to step through the line, or Practice to play it yourself."}</div>
      <div class="ls-strip">${strip}</div>
      <div class="ls-ctrl">${LS.practice ? `<button id="lsStop">Stop practice</button><button id="lsHint">Hint</button>` : `<button id="lsStart" title="Start">⏮</button><button id="lsPrev" title="Back (←)">◀</button><button id="lsNextM" title="Next (→)">▶</button><button class="green" id="lsPractice">Practice this line</button>`}</div>
      <div class="ls-box"><div class="ls-sub">The plan after the opening</div><ul>${l.plans.map(p => `<li>${hz(esc(p))}</li>`).join("")}</ul></div>
      <div class="ls-box warn"><div class="ls-sub">Watch out</div><p>${hz(esc(l.trap))}</p></div>`;
    const $ = id => document.getElementById(id);
    $("lsBack").onclick = () => openLessons();
    el.querySelectorAll(".ls-chips button").forEach(b => b.onclick = () => { LS.line = b.dataset.line; LS.k = 0; LS.practice = false; renderLesson(); showPos(null); });
    el.querySelectorAll(".ls-mv").forEach(s => s.onclick = () => { if (LS.practice) return; LS.k = +s.dataset.k; renderLesson(); showPos(null); });
    if (LS.practice) { $("lsStop").onclick = () => { LS.practice = false; INPUT = null; renderLesson(); showPos(null); }; $("lsHint").onclick = () => { const m = moves[LS.k]; if (m) overlay(`<g class="ov arrowg">${arrow(m.uci.slice(0, 2), m.uci.slice(2, 4), "#81b64c", .9)}</g>`); }; }
    else { $("lsStart").onclick = () => { LS.k = 0; renderLesson(); showPos(null); }; $("lsPrev").onclick = () => stepLesson(-1); $("lsNextM").onclick = () => stepLesson(1); $("lsPractice").onclick = startPractice; }
    if (fresh) showPos(null);
  }
  function practiceText(moves, nextIsYou) { if (LS.k >= moves.length) return `${FX.CHECK}<b class="ok">Line complete!</b> Nice. Try another line, or practice this one again tomorrow so it sticks.`;
    return nextIsYou ? `<b>Your move.</b> ${LS.wrong ? "Not the lesson move. Try again (or use a hint)." : "Play the lesson move on the board."}` : "Opponent is thinking…"; }
  function showPos(anim) {
    const l = LS.lesson, moves = lineMoves(l, LS.line), fen = fenAt(moves, LS.k), last = LS.k > 0 ? moves[LS.k - 1].uci : null;
    const next = !LS.practice && LS.k < moves.length ? moves[LS.k].uci : null;
    drawBoard(fen, last, null, null, anim || null);
    if (next) overlay(`<g class="ov arrowg">${arrow(next.slice(0, 2), next.slice(2, 4), "#6ea0d8", .55)}</g>`);
    bars(sideBar(l.side === "w" ? "b" : "w", "Opponent"), sideBar(l.side, "You"));
  }
  function stepLesson(d) {
    const l = LS.lesson, moves = lineMoves(l, LS.line); const nk = Math.max(0, Math.min(moves.length, LS.k + d)); if (nk === LS.k) return;
    const anim = d === 1 ? animFor(moves[LS.k].uci, fenAt(moves, LS.k), false) : animFor(moves[nk].uci, fenAt(moves, nk), true);
    if (d === 1) { const san = moves[LS.k].san; snd(san.includes("x") ? "capture" : san.startsWith("O-O") ? "castle" : san.includes("+") ? "check" : "move"); } else snd("move");
    LS.k = nk; renderLesson(); showPos(anim);
  }
  function startPractice() { LS.practice = true; LS.k = 0; LS.wrong = 0; renderLesson(); showPos(null); practiceLoop(); }
  function practiceLoop() {
    const l = LS.lesson, moves = lineMoves(l, LS.line);
    if (LS.k >= moves.length) { const d = lLoad(); d[l.id] = d[l.id] || {}; d[l.id][LS.line === "main" ? "main" : "b" + LS.line] = Date.now(); try { localStorage.setItem(LKEY, JSON.stringify(d)); } catch (e) { } snd("end"); renderLesson(); return; }
    const youMove = (LS.k % 2 === 0) === (l.side === "w"), fen = fenAt(moves, LS.k);
    if (!youMove) { renderLesson(); animTimer = setTimeout(() => { const m = moves[LS.k]; LS.k++; snd(m.san.includes("x") ? "capture" : "move"); renderLesson(); showPos(animFor(m.uci, fen, false)); practiceLoop(); }, 550); return; }
    waitInput(fen, uci => {
      const m = moves[LS.k];
      if (uci === m.uci || (m.uci.length === 5 && uci.slice(0, 4) === m.uci.slice(0, 4))) { LS.k++; LS.wrong = 0; snd(m.san.includes("x") ? "capture" : m.san.startsWith("O-O") ? "castle" : "move"); renderLesson(); showPos(animFor(m.uci, fen, false)); overlay(badge(m.uci.slice(2, 4), "best")); practiceLoop(); }
      else { LS.wrong++; const c = new Chess(fen); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: "q" }); drawBoard(c.fen(), uci, null, null, animFor(uci, fen, false)); shake(); snd("bad");
        renderLesson(); animTimer = setTimeout(() => { showPos(animFor(uci, fen, true)); if (LS.wrong >= 2) overlay(`<g class="ov arrowg">${arrow(m.uci.slice(0, 2), m.uci.slice(2, 4), "#81b64c", .9)}</g>`); practiceLoop(); }, 800); }
    });
  }
  document.addEventListener("keydown", e => {
    if (MODE !== "learn" || !LS.lesson || LS.practice || e.target.matches("input,textarea,select")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); stepLesson(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); stepLesson(-1); }
  }, true);

  // restore last mode
  setTimeout(() => { let m = "review"; try { m = localStorage.getItem("gr-mode") || "review"; } catch (e) { } if (m !== "review") setMode(m); }, 50);
  window.setMode = setMode;
  window.__pzCur = () => PZ.cur;
})();
