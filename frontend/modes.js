/* Puzzles + Openings modes for Game Review. Uses globals from the main script:
   drawBoard, animFor, snd, iconSVG, esc, isHero, libEntries, gameId, SFEngine, ENGINE, flipped, curPieces, render, tab, PHNAME, COLORS, Analyzer, Chess */
(function () {
  const T = window.TRAINING || { drills: [], lessons: [] };
  let MODE = "review";
  window.currentMode = () => MODE;

  // ================= mode switching =================
  const right = document.querySelector(".right"), app = document.querySelector(".app");
  function setMode(m) {
    // leaving a puzzle or lesson mid-move: give the board back to normal scrolling
    INPUT = null; SEL = null; svg.classList.remove("inputting");
    if (typeof analyzing !== "undefined" && analyzing) return;
    MODE = m; INPUT = null; SEL = null; stopAnim();
    if (MODE === "play" && m !== "play") plToken++; // leaving a coached game: stop waiting on the engine (the game is saved)
    for (const k of ["review", "puzzles", "learn", "profile", "play"]) { right.classList.toggle("mode-" + k, k === m); app.classList.toggle("mode-" + k, k === m); }
    document.querySelectorAll(".modebar button, #tabbar button[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    document.documentElement.classList.toggle("m-noNav", m !== "review");
    if (window.PLATFORM && PLATFORM.isPhone) window.scrollTo({ top: 0, behavior: "smooth" });
    document.getElementById("puzzlePanel").hidden = m !== "puzzles";
    document.getElementById("learnPanel").hidden = m !== "learn";
    document.getElementById("profilePanel").hidden = m !== "profile";
    document.getElementById("playPanel").hidden = m !== "play";
    if (m === "review") { prevPly = null; window._noanim = true; render(); }
    if (typeof size === "function") size();
    if (m === "puzzles") openPuzzles();
    if (m === "learn") openLessons();
    if (m === "profile") openProfile();
    if (m === "play") openPlay();
    try { localStorage.setItem("gr-mode", m); } catch (e) { }
    if (window.onModeChange) window.onModeChange(m);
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
    const add = p => { if (seen.has(key(p.fen))) return; seen.add(key(p.fen)); list.push(p); };
    for (const x of libEntries()) Shared.gamePuzzles(x.D, HERO).forEach(add);
    // moves you took back in coached games: exactly the positions you got wrong
    try { (JSON.parse(localStorage.getItem("gr-pzx") || "[]")).forEach(add); } catch (e) { }
    // puzzles from games analyzed in the background (Streamlit app), newest games first
    for (const g of (window.serverGames ? serverGames() : [])) (g.puzzles || []).forEach(add);
    for (const d of T.drills) { if (seen.has(key(d.fen))) continue; seen.add(key(d.fen));
      list.push({ id: "d:" + d.id, src: "drill", theme: d.theme, title: d.title, fen: d.fen, side: d.side, kind: d.kind, limit: d.limit, best: d.best, line: null, lineSan: d.line, score: d.score, strict: d.strict, prompt: d.prompt, explain: d.explain }); }
    return list;
  }
  let PZ = { skipped: new Set(), list: [], cur: null, filter: "due", tries: 0, failed: false, done: false, mateMoves: 0, hints: 0, streak: 0 };
  function queue() {
    const st = pzLoad(), now = Date.now();
    let L = PZ.list.filter(p => PZ.filter === "focus" && PZ.focus ? PZ.focus.test(p) : PZ.filter === "games" ? p.src !== "drill" : PZ.filter === "themes" ? p.src === "drill" : true);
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
  window.resetPuzzles = () => { if (PZ.list.length) PZ.list = buildPuzzles(); };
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
    el.innerHTML = `<div class="pz-filters">${PZ.focus ? f("focus", esc(PZ.focus.label)) : ""}${f("due", `Due (${s.due})`)}${f("games", "My games")}${f("themes", "Themes")}${f("all", "All")}</div>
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
      const W = pzWhy(p, fen, uci);
      fb(`${FX.CHECK}<b class="ok">${first ? "Correct!" : "Got it!"}</b> ${esc(note)} ${markedWhy(W)}${(p.lineSan && p.lineSan.length > 1) ? `<div class="pz-line">Line: ${lineWords(p.lineSan, 3)} <button class="ghostbtn" id="pzPlay">Play it out</button></div>` : ""}`, "good");
      const pl = document.getElementById("pzPlay"); if (pl) pl.onclick = () => playMoves(fen, p.line || [p.best], () => drawMarks(W));
      document.getElementById("pzNext").hidden = false; document.getElementById("pzSkip").hidden = true; document.getElementById("pzHint").hidden = true; document.getElementById("pzSol").hidden = true;
      drawMarks(W);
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
  // why the answer works, with the pieces it names marked on the board
  function pzWhy(p, fen, played) {
    if (p.explain) return { why: p.explain, marks: autoMarks(p.explain, fen, played || p.best, p.side).slice(0, 3) };
    const r = Analyzer.whyBestM(fen, p.line || [p.best]);
    return { why: r.text || "", marks: r.marks || [] };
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
    else { const W = pzWhy(p, p.fen, null);
      drawMarks(W);
      fb(`<b>Solution:</b> ${p.lineSan && p.lineSan.length ? lineWords(p.lineSan, 3) : esc(p.best)}. ${markedWhy(W)} <span class="pz-sub">This one will come back soon.</span>`, "");
      playMoves(p.fen, (p.line || [p.best]).slice(0, 5), () => drawMarks(W)); }
    document.getElementById("pzNext").hidden = false; document.getElementById("pzSkip").hidden = true; document.getElementById("pzHint").hidden = true; document.getElementById("pzSol").hidden = true;
  }

  // ================= OPENINGS (Learn) =================
  const LKEY = "gr-lessons"; const lLoad = () => { try { return JSON.parse(localStorage.getItem(LKEY) || "{}"); } catch (e) { return {}; } };
  let LS = { lesson: null, line: "main", k: 0, practice: false, wrong: 0 };
  function lineMoves(l, line) { if (line === "main") return l.main; const b = l.branches[+line]; return l.main.slice(0, b.start).concat(b.moves); }
  function fenAt(moves, k) { const c = new Chess(); for (let i = 0; i < k; i++) c.move({ from: moves[i].uci.slice(0, 2), to: moves[i].uci.slice(2, 4), promotion: moves[i].uci[4] || "q" }); return c.fen(); }
  function openLessons() { LS.lesson = null; renderLessonList(); if (typeof size === "function") setTimeout(size, 0); flipped = false; drawBoard(new Chess().fen(), null, null, null, null); bars(sideBar("b", "Black"), sideBar("w", "White")); }
  function renderLessonList() {
    document.querySelector(".app").classList.remove("ls-open");
    const el = document.getElementById("learnPanel"), done = lLoad();
    const card = l => { const d = done[l.id] || {}, n = Object.keys(d).length, total = 1 + l.branches.length;
      return `<div class="ls-card" data-id="${l.id}"><div class="ls-top"><span class="ls-side ${l.side}">${l.side === "w" ? "As White" : "As Black"}</span>${n ? `<span class="ls-done">${n}/${total} lines practiced</span>` : ""}</div>
        <div class="ls-name">${esc(l.title)}</div><div class="ls-tag">${esc(l.tag)}</div></div>`; };
    el.innerHTML = `<div class="ls-intro"><b>High-yield openings</b> for when your brain is tired. Watch a line with a short reason for every move, then practice it on the board.</div>
      <div class="ls-group">For White</div>${T.lessons.filter(l => l.side === "w").map(card).join("")}
      <div class="ls-group">For Black</div>${T.lessons.filter(l => l.side === "b").map(card).join("")}`;
    el.querySelectorAll(".ls-card").forEach(c => c.onclick = () => openLesson(T.lessons.find(l => l.id === c.dataset.id)));
  }
  function openLesson(l) { LS = { lesson: l, line: "main", k: 0, practice: false, wrong: 0 }; flipped = l.side === "b"; renderLesson(true); if (typeof size === "function") size(); if (window.PLATFORM && PLATFORM.isPhone) window.scrollTo({ top: 0 }); }
  function renderLesson(fresh) {
    if (window.saveState) setTimeout(saveState, 0);
    document.querySelector(".app").classList.add("ls-open");
    const l = LS.lesson, el = document.getElementById("learnPanel"), moves = lineMoves(l, LS.line), done = lLoad()[l.id] || {};
    const chips = [`<button data-line="main" class="${LS.line === "main" ? "on" : ""}">Main line${done.main ? " ✓" : ""}</button>`].concat(l.branches.map((b, i) => `<button data-line="${i}" class="${LS.line === String(i) ? "on" : ""}">${esc(b.name)}${done["b" + i] ? " ✓" : ""}</button>`)).join("");
    const strip = moves.map((m, i) => `${i % 2 === 0 ? `<span class="ls-num ${i >= LS.k && LS.practice ? "hidden" : ""}">${i / 2 + 1}.</span>` : ""}<span class="ls-mv ${i === LS.k - 1 ? "on" : ""} ${i >= LS.k && LS.practice ? "hidden" : ""}" data-k="${i + 1}">${esc(m.san)}</span>`).join(" ");
    const cur = LS.k > 0 ? moves[LS.k - 1] : null;
    const noteTxt = cur ? (cur.note || (LS.k % 2 === (l.side === "w" ? 0 : 1) ? "Your opponent's move." : "")) : "";
    LS.marks = cur && !LS.practice && window.autoMarks ? autoMarks(noteTxt, fenAt(moves, LS.k), cur.uci, l.side).slice(0, 3) : [];
    const youSide = l.side, nextIsYou = LS.k < moves.length && ((LS.k % 2 === 0) === (youSide === "w"));
    el.innerHTML = `<button class="ls-back" id="lsBack">← All openings</button>
      <div class="ls-name big">${esc(l.title)} <span class="ls-side ${l.side}">${l.side === "w" ? "As White" : "As Black"}</span></div>
      ${fresh || LS.k === 0 ? `<p class="ls-idea">${hz(esc(l.idea))}</p>` : ""}
      <div class="ls-chips">${chips}</div>
      <div class="ls-note ${LS.practice ? "practice" : ""}" id="lsNote">${LS.practice ? practiceText(moves, nextIsYou) : cur ? `<b>${hz(`${Math.ceil(LS.k / 2)}${LS.k % 2 ? "." : "..."} ${esc(cur.san)}`)}</b> ${hz(markedWhy({ why: noteTxt, marks: LS.marks }))}` : "Press ▶ to step through the line, or Practice to play it yourself."}</div>
      <div class="ls-strip">${strip}</div>
      <div class="ls-ctrl">${LS.practice ? `<button id="lsStop">Stop practice</button><button id="lsHint">Hint</button>` : `<button id="lsStart" title="Start" aria-label="Start">${ICON("first")}</button><button id="lsPrev" title="Back (←)" aria-label="Back">${ICON("prev")}</button><button id="lsNextM" title="Next (→)" aria-label="Next">${ICON("next")}</button><button class="green" id="lsPractice">Practice this line</button>`}</div>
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
    if (LS.marks && LS.marks.length && !LS.practice) drawMarks({ marks: LS.marks });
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


  // ================= PROFILE: what's working, what isn't, and what to do about it =================
  const firstMoves = pgn => { const s = String(pgn || "").replace(/\[[^\]]*\]/g, "").replace(/\{[^}]*\}/g, ""); const m = s.match(/(?:^|\s)1\.\s*([^\s.]+)\s+(?:1\.\.\.\s*)?([^\s.]+)/); return m ? [m[1].replace(/[+#?!]/g, ""), m[2].replace(/[+#?!]/g, "")] : [null, null]; };
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const pts = g => g.heroResult === "win" ? 1 : g.heroResult === "draw" ? .5 : 0;
  async function openProfile() {
    const el = document.getElementById("profilePanel");
    flipped = false; drawBoard(new Chess().fen(), null, null, null, null); bars(sideBar("b", "Opponent"), sideBar("w", HERO));
    el.innerHTML = `<div class="pf-skel"><i class="fx-skel"></i><i class="fx-skel"></i><i class="fx-skel"></i><i class="fx-skel"></i></div>`;
    let games = [];
    try { games = (await collectGames()).filter(g => g.heroColor === "w" || g.heroColor === "b"); } catch (e) { }
    if (MODE !== "profile") return;
    if (games.length < 3) {
      el.innerHTML = `<div class="pf-head"><h2>Your profile</h2></div><p class="pf-empty">Your profile fills in once there are at least 3 reviewed games of yours. You have ${games.length} so far. Play a few on chess.com (they're analyzed automatically) or paste some in.</p>`;
      return;
    }
    const S = progressStats(games), n = S.n;
    const recent = games.slice(-10), older = games.slice(0, -10);
    const accOf = g => g.accuracy ? g.accuracy[g.heroColor === "w" ? 0 : 1] : null;
    const accR = avg(recent.map(accOf).filter(x => x != null)), accO = avg(older.map(accOf).filter(x => x != null));
    // ratings by time control, newest last
    const byTc = {}; for (const g of games) { const k = tcOf(g) || "other"; (byTc[k] = byTc[k] || []).push(g); }
    const eloOf = g => +(g.heroColor === "w" ? g.whiteElo : g.blackElo) || null;
    const phases = ["opening", "middlegame", "endgame"].map(k => ({ k, v: avg(S.phase[k]) })).filter(x => x.v != null).sort((a, b) => b.v - a.v);
    const perGame = k => avg(S.per[k]) || 0;
    const greats = games.reduce((s, g) => s + ((g.counts && g.counts.great ? g.counts.great[g.heroColor === "w" ? 0 : 1] : 0) + (g.counts && g.counts.brilliant ? g.counts.brilliant[g.heroColor === "w" ? 0 : 1] : 0)), 0);
    // openings by colour and first moves
    const asW = games.filter(g => g.heroColor === "w"), asB = games.filter(g => g.heroColor === "b");
    const scoreOf = L => L.length ? L.reduce((s, g) => s + pts(g), 0) / L.length : null;
    const fm = games.map(g => ({ g, f: firstMoves(g.pgn) }));
    const wFirst = {}; fm.filter(x => x.g.heroColor === "w" && x.f[0]).forEach(x => (wFirst[x.f[0]] = wFirst[x.f[0]] || []).push(x.g));
    const bVs = {}; fm.filter(x => x.g.heroColor === "b" && x.f[0]).forEach(x => (bVs[x.f[0]] = bVs[x.f[0]] || []).push(x.g));
    const ops = Object.entries(S.openings).map(([k, e]) => ({ side: k.split("|")[0], name: k.split("|")[1], n: e.n, s: e.pts / e.n })).filter(o => o.name !== "Unknown");
    const themes = Object.entries(S.themes).map(([k, L]) => ({ k, L, t: THEMES.find(t => t.k === k) })).filter(x => x.k !== "tempo").sort((a, b) => b.L.length - a.L.length);
    const tcs = Object.entries(byTc).filter(([k, L]) => k !== "other" && L.length >= 15).map(([k, L]) => ({ k, n: L.length, s: scoreOf(L), acc: avg(L.map(accOf).filter(x => x != null)) }));

    // ---- what's working
    const good = [];
    if (phases.length >= 2 && phases[0].v - phases[phases.length - 1].v >= 4) good.push({ t: `Your ${PHNAME[phases[0].k].toLowerCase()} is your strongest phase`, e: `${phases[0].v.toFixed(0)}% accuracy on average, against ${phases[phases.length - 1].v.toFixed(0)}% in the ${PHNAME[phases[phases.length - 1].k].toLowerCase()}.` });
    const bestOp = ops.filter(o => o.n >= 6 && o.s >= .6).sort((a, b) => b.s - a.s || b.n - a.n)[0];
    if (bestOp) good.push({ t: `The ${bestOp.name} works for you as ${bestOp.side}`, e: `${Math.round(bestOp.s * bestOp.n * 2) / 2} points from ${bestOp.n} games. Keep playing it.` });
    const bestTc = tcs.slice().sort((a, b) => b.s - a.s)[0];
    if (bestTc && tcs.length > 1 && bestTc.s >= .5) good.push({ t: `${bestTc.k[0].toUpperCase() + bestTc.k.slice(1)} suits you best`, e: `You score ${pct(bestTc.s * bestTc.n, bestTc.n)}% there over ${bestTc.n} games.` });
    if (greats >= 2) good.push({ t: `You find strong moves`, e: `${greats} great or brilliant moves across your games: the only moves that kept your position together.` });
    if (accR != null && accO != null && accR - accO >= 3) good.push({ t: "You're getting more accurate", e: `${accR.toFixed(0)}% over your last 10 games, up from ${accO.toFixed(0)}% before that.` });
    if (perGame("blunder") < .8) good.push({ t: "Big blunders are rare", e: `${perGame("blunder").toFixed(1)} per game on average.` });
    const scW = scoreOf(asW), scB = scoreOf(asB);
    if (scW != null && scB != null && Math.abs(scW - scB) >= .15 && asW.length >= 3 && asB.length >= 3) good.push({ t: `You're stronger with ${scW > scB ? "White" : "Black"}`, e: `${pct(Math.max(scW, scB), 1)}% score with ${scW > scB ? "White" : "Black"}, ${pct(Math.min(scW, scB), 1)}% with ${scW > scB ? "Black" : "White"}.` });

    // ---- where the points go
    const bad = [];
    for (const th of themes.slice(0, 2)) { const ex = th.L[th.L.length - 1]; bad.push({ t: th.t.label, e: `${th.L.length} time${th.L.length === 1 ? "" : "s"} in your games. ${th.t.tip}`, g: ex.g, ply: ex.km.ply }); }
    if (phases.length >= 2 && phases[0].v - phases[phases.length - 1].v >= 4) { const w = phases[phases.length - 1]; bad.push({ t: `The ${PHNAME[w.k].toLowerCase()} costs you the most`, e: `${w.v.toFixed(0)}% accuracy there on average.` }); }
    const worstOp = ops.filter(o => o.n >= 6 && o.s <= .35).sort((a, b) => a.s - b.s)[0];
    if (worstOp) bad.push({ t: `The ${worstOp.name} as ${worstOp.side} isn't working`, e: `${Math.round(worstOp.s * worstOp.n * 2) / 2} points from ${worstOp.n} games.` });
    const worstTc = tcs.slice().sort((a, b) => a.s - b.s)[0];
    if (worstTc && tcs.length > 1 && bestTc && bestTc.s - worstTc.s >= .2) bad.push({ t: `${worstTc.k[0].toUpperCase() + worstTc.k.slice(1)} is your weakest time control`, e: `${pct(worstTc.s * worstTc.n, worstTc.n)}% score over ${worstTc.n} games${worstTc.acc != null ? `, ${worstTc.acc.toFixed(0)}% accuracy` : ""}.` });
    if (perGame("blunder") >= 1.2) bad.push({ t: "Blunders decide too many games", e: `${perGame("blunder").toFixed(1)} per game on average. One blunder check before each move would save most of them.` });

    // ---- recommended lessons: from your mistakes, and to reinforce what works
    const recs = [], seenRec = new Set(); const rec = (k, r) => { if (!seenRec.has(k)) { seenRec.add(k); recs.push(r); } };
    const pzCount = test => { if (!PZ.list.length) PZ.list = buildPuzzles(); return PZ.list.filter(test).length; };
    const fixTest = p => p.src === "fix", mateTest = p => p.src === "mate" || p.theme === "Checkmate patterns", punishTest = p => p.src === "punish" || p.theme === "Win material";
    for (const th of themes.slice(0, 3)) {
      if (["hung", "pawn"].includes(th.k)) rec("fix", { tag: "Fix", t: "Redo your own mistakes", e: `Every position where you dropped material, ready to replay. ${pzCount(fixTest)} puzzles.`, go: "Practice", act: () => window.practiceFocus("Your mistakes", fixTest) });
      if (["missedMate", "mateAllowed"].includes(th.k)) rec("mate", { tag: "Fix", t: "Checkmate patterns", e: `Mates you missed in your games plus the classic patterns. ${pzCount(mateTest)} puzzles.`, go: "Practice", act: () => window.practiceFocus("Checkmates", mateTest) });
      if (["missedWin", "tactic"].includes(th.k)) rec("tac", { tag: "Fix", t: "Spot the free material", e: `Moments your opponent left something loose, and how to take it. ${pzCount(punishTest)} puzzles.`, go: "Practice", act: () => window.practiceFocus("Win material", punishTest) });
      if (th.k === "queenTrade") rec("tac", { tag: "Fix", t: "Spot the free material", e: `Keep the pressure on when you're ahead. ${pzCount(punishTest)} puzzles.`, go: "Practice", act: () => window.practiceFocus("Win material", punishTest) });
    }
    const weakPhase = phases.length >= 2 ? phases[phases.length - 1].k : null;
    if (weakPhase === "endgame") rec("end", { tag: "Fix", t: "Endgame basics", e: "Pawn races, the rule of the square, and mating with a queen or rook.", go: "Practice", act: () => window.practiceFocus("Endgames", p => p.theme === "Pawn races" || p.theme === "Checkmate patterns") });
    // openings: the lesson that matches what you actually play
    const LES = id => T.lessons.find(l => l.id === id), lesDone = id => { try { const d = JSON.parse(localStorage.getItem("gr-lessons") || "{}"); return d[id] ? Object.keys(d[id]).length || 1 : 0; } catch (e) { return 0; } };
    const opRec = (id, why, tag) => { const l = LES(id); if (l) rec("les-" + id, { tag, t: `${l.title} (${l.side === "w" ? "as White" : "as Black"})`, e: why, go: lesDone(id) ? "Review lesson" : "Open lesson", act: () => window.openLessonById(id) }); };
    const topW = Object.entries(wFirst).sort((a, b) => b[1].length - a[1].length)[0];
    if (topW) { const [mv, L] = topW, s = scoreOf(L); const id = lessonFor("w", mv);
      opRec(id, s < .5 || weakPhase === "opening" ? `You open with ${sanWords(mv).replace(/^pawn to /, "the ")} pawn in ${L.length} games but score ${pct(s, 1)}%. This gives you a plan you can play half asleep.` : `Your White games score ${pct(s, 1)}% already. Lock in the plan so it stays automatic.`, s < .5 || weakPhase === "opening" ? "Fix" : "Reinforce"); }
    for (const mv of ["e4", "d4"]) { const L = bVs[mv]; if (L && L.length >= 2) {
      const rep = {}; L.forEach(g => { const r = firstMoves(g.pgn)[1]; if (r) rep[r] = (rep[r] || 0) + 1; });
      const id = lessonFor("b", mv, (Object.entries(rep).sort((a, b) => b[1] - a[1])[0] || [])[0]); const s = scoreOf(L); opRec(id, s < .5 ? `Against ${sanWords(mv).replace(/^pawn to /, "")} you score ${pct(s, 1)}% over ${L.length} games. A solid answer that's easy to remember.` : `Against ${sanWords(mv).replace(/^pawn to /, "")} you score ${pct(s, 1)}%. Keep the setup sharp.`, s < .5 ? "Fix" : "Reinforce"); } }
    if (themes.some(t => t.k === "mateAllowed")) opRec("earlyqueen", "You've been caught by early queen attacks. Here's the calm way to shut them down.", "Fix");
    // a coached game with your weaker colour
    const weakSide = scW != null && scB != null ? (scW < scB ? "w" : "b") : "w";
    rec("play", { tag: scW != null && scB != null && Math.abs(scW - scB) >= .15 ? "Fix" : "Reinforce", t: `A coached game as ${weakSide === "w" ? "White" : "Black"}`, e: "Play the strongest engine with the coach showing the best move every turn, and a quick question on why it's best.", go: "Start", act: () => window.startCoachedGame(weakSide) });
    if (bestOp) rec("keep", { tag: "Reinforce", t: `Keep playing the ${bestOp.name}`, e: `It's your best-scoring opening as ${bestOp.side}. Replay your wins with it to see why it works.`, go: "Show my games", act: () => openProgress() });

    { const k = recs.findIndex(r => /^A coached game/.test(r.t)); if (k > 2) recs.splice(2, 0, recs.splice(k, 1)[0]); } // always offer the coached game
    // ---- render
    const tcLine = Object.entries(byTc).filter(([k]) => k !== "other").map(([k, L]) => { const e = L.map(eloOf).filter(Boolean); return e.length ? `<span class="pf-rt"><b>${k[0].toUpperCase() + k.slice(1)}</b> ${e[e.length - 1]}</span>` : ""; }).join("");
    const card = (label, val, sub, id) => `<div class="pf-card"><span class="pf-k">${label}</span><b class="pf-n" ${id ? `id="${id}"` : ""}>${val}</b>${sub ? `<span class="pf-s">${sub}</span>` : ""}</div>`;
    const accAll = avg(S.acc);
    const item = (x, kind, i) => `<li class="pf-it ${kind}" style="--i:${i}"><span class="pf-dot"></span><div><b>${esc(x.t)}</b><p>${esc(x.e)}</p>${x.g ? `<button class="pf-link" data-gi="${i}">See it in your game →</button>` : ""}</div></li>`;
    el.innerHTML = `<div class="pf-head"><h2 id="pfTitle">${esc(HERO)}</h2><button class="ghostbtn" id="pfStats">All stats</button></div>
      ${tcLine ? `<div class="pf-rts">${tcLine}</div>` : ""}
      <div class="pf-cards">${card("Games", "0", `${S.w}W · ${S.l}L · ${S.d}D`, "pfN")}${card("Accuracy", "0%", accR != null && accO != null ? `${accR >= accO ? "▲" : "▼"} ${Math.abs(accR - accO).toFixed(1)} lately` : "", "pfA")}${card("Blunders", perGame("blunder").toFixed(1), "per game")}</div>
      <h3 class="pf-h ok">What's working</h3><ul class="pf-list">${good.length ? good.slice(0, 4).map((x, i) => item(x, "ok", i)).join("") : `<li class="pf-none">Not enough games to say yet.</li>`}</ul>
      <h3 class="pf-h bad">Where the points go</h3><ul class="pf-list">${bad.length ? bad.slice(0, 4).map((x, i) => item(x, "bad", i)).join("") : `<li class="pf-none">Nothing stands out. Nice.</li>`}</ul>
      <h3 class="pf-h">Recommended for you</h3><div class="pf-recs">${recs.slice(0, 6).map((r, i) => `<div class="pf-rec" style="--i:${i}"><span class="pf-tag ${r.tag === "Fix" ? "fix" : "keep"}">${r.tag === "Fix" ? "From your mistakes" : "Reinforce"}</span><b>${esc(r.t)}</b><p>${esc(r.e)}</p><button class="green" data-ri="${i}">${esc(r.go)}</button></div>`).join("")}</div>`;
    FX.num(document.getElementById("pfN"), String(n)); FX.num(document.getElementById("pfA"), accAll != null ? accAll.toFixed(1) + "%" : "–");
    FX.reveal(document.getElementById("pfTitle"));
    document.getElementById("pfStats").onclick = () => openProgress();
    el.querySelectorAll("[data-ri]").forEach(b => b.onclick = () => recs[+b.dataset.ri].act());
    const badShown = bad.slice(0, 4);
    el.querySelectorAll(".pf-link").forEach(b => b.onclick = () => { const x = badShown[+b.dataset.gi]; if (x && x.g) openGameAt(x.g, x.ply); });
    if (window.FX && FX.tilt) FX.tilt(".pf-rec", 4);
  }
  async function openGameAt(g, ply) {
    setMode("review");
    if (g._server) { const s = serverGames().find(x => x.file === g._server); if (s) await openServerGame(s); }
    else if (g._local) { const x = libEntries().find(y => y.id === g._local); if (x) loadGame(x.D); }
    else if (g.pgn) { try { runAnalysis(Analyzer.parseGame(g.pgn), 18); return; } catch (e) { } }
    if (ply) setTimeout(() => { tab("M"); go(ply); }, 60);
  }
  // which lesson matches what you actually play
  function lessonFor(side, first, reply) {
    if (side === "w") return first === "e4" ? (Math.random() < .5 ? "italian" : "scotch") : first === "d4" ? "qgambit" : "london";
    if (first === "e4") return reply === "c6" ? "caro" : reply === "d5" ? "scandi" : reply === "e5" ? "twoknights" : "caro";
    if (first === "d4") return reply === "Nf6" || reply === "g6" ? "kid" : "slav";
    return "kid";
  }
  const pzFix = p => p.src === "fix", pzMate = p => p.src === "mate" || p.theme === "Checkmate patterns", pzWin = p => p.src === "punish" || p.theme === "Win material";
  function themeAction(k) {
    if (["hung", "pawn"].includes(k)) return { go: "Redo my mistakes", act: () => window.practiceFocus("Your mistakes", pzFix) };
    if (["missedMate", "mateAllowed"].includes(k)) return { go: "Practice checkmates", act: () => window.practiceFocus("Checkmates", pzMate) };
    if (["missedWin", "tactic", "queenTrade"].includes(k)) return { go: "Practice winning material", act: () => window.practiceFocus("Win material", pzWin) };
    return null;
  }
  window.coachNextSteps = D => {
    const C = D.meta.coached, me = C.side === "w" ? 0 : 1, out = [], meW = C.side === "w";
    if (C.undos) out.push({ t: `Replay the ${C.undos} move${C.undos === 1 ? "" : "s"} you took back.`, e: "They're in your puzzle deck now, so you'll see them again until they stick.", go: "Practice them", act: () => window.practiceFocus("Coached-game mistakes", p => String(p.id).startsWith("cg:")) });
    const bad = D.moves.filter(m => m.white === meW && ["mistake", "blunder", "miss"].includes(m.cls));
    const counts = {}; for (const m of bad) { const t = THEMES.find(t => t.test(m.why || "", m.cls)); if (t && t.k !== "tempo") counts[t.k] = (counts[t.k] || 0) + 1; }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    if (top) { const t = THEMES.find(x => x.k === top[0]), a = themeAction(top[0]); out.push({ t: t.label + ".", e: t.tip, go: a && a.go, act: a && a.act }); }
    const op = D.phases && D.phases.opening ? D.phases.opening[me] : null, mid = D.phases && D.phases.middlegame ? D.phases.middlegame[me] : null;
    const fm = D.moves.slice(0, 2).map(m => m.san);
    if (op != null && (op < 75 || (mid != null && op < mid - 8))) { const id = lessonFor(C.side, fm[0], fm[1]), l = T.lessons.find(x => x.id === id);
      if (l) out.push({ t: `Tighten up your opening.`, e: `${Math.round(op)}% accuracy in the opening. The ${l.title} lesson gives you a setup to rely on.`, go: "Open lesson", act: () => window.openLessonById(id) }); }
    const k = LEVELS.findIndex(l => l.k === C.levelKey), acc = D.accuracy[me];
    if (C.kind === "practice") {
      if (C.outcome === "win" && k < LEVELS.length - 1 && (C.undos || 0) + (C.hints || 0) <= 3) out.push({ t: `Move up to ${LEVELS[k + 1].name}.`, e: `You won on ${LEVELS[k].name} with ${acc}% accuracy${C.undos || C.hints ? " and little help" : " and no help"}.`, go: `Play ${LEVELS[k + 1].name}`, act: () => { setMode("play"); startPlay(C.side, "practice", LEVELS[k + 1].k); } });
      else out.push({ t: C.outcome === "win" ? `Win again on ${C.level} with fewer undos and hints.` : `Have another go on ${C.level}.`, e: C.outcome === "win" ? `Aim for ${Math.max(0, (C.undos || 0) + (C.hints || 0) - 2)} or fewer this time.` : "Take your time on each move, and check what Stockfish is threatening before you play.", go: "Play again", act: () => { setMode("play"); startPlay(C.side, "practice", C.levelKey); } });
    } else out.push({ t: "Try it without the coach.", e: "Play a practice game on Club level and use hints only when you're stuck.", go: "Practice game", act: () => { setMode("play"); startPlay(C.side, "practice", "club"); } });
    return out.slice(0, 4);
  };
  window.practiceFocus = (label, test) => { PZ.focus = { label, test }; PZ.filter = "focus"; PZ.skipped.clear(); setMode("puzzles"); };
  window.openLessonById = id => { const l = T.lessons.find(x => x.id === id); setMode("learn"); if (l) openLesson(l); };

  // ================= COACHED GAMES: you vs Stockfish at full strength, guided move by move =================
  const PLKEY = "gr-play", ENG_MS = 2000, ENG_DEPTH = 24, PRE_MS = 1300, PRE_DEPTH = 20;
  let PL = null, PLENG = null, plBusy = false, plToken = 0;
  const LEVELS = [
    { k: "beginner", name: "Beginner", elo: "~800", o: { skill: 0, depth: 1, movetime: 60 } },
    { k: "casual", name: "Casual", elo: "~1100", o: { skill: 3, depth: 4, movetime: 150 } },
    { k: "club", name: "Club", elo: "~1400", o: { elo: 1400, depth: 12, movetime: 500 } },
    { k: "strong", name: "Strong", elo: "~1800", o: { elo: 1800, depth: 16, movetime: 800 } },
    { k: "expert", name: "Expert", elo: "~2200", o: { elo: 2200, depth: 18, movetime: 1200 } },
    { k: "max", name: "Maximum", elo: "full strength", o: null }];
  const levelOf = k => LEVELS.find(l => l.k === k) || LEVELS[5];
  const plSave = () => { try { if (PL) localStorage.setItem(PLKEY, JSON.stringify({ undos: PL.undos || 0, kind: PL.kind, level: PL.level, hints: PL.hints, cls: PL.cls, side: PL.side, ucis: PL.ucis, P: PL.P, over: PL.over, result: PL.result, quiz: PL.quiz, feed: PL.feed.slice(-6) })); else localStorage.removeItem(PLKEY); } catch (e) { } };
  const plLoad = () => { try { return JSON.parse(localStorage.getItem(PLKEY) || "null"); } catch (e) { return null; } };
  async function plEngine() { if (!PLENG) PLENG = new SFEngine(64); await PLENG.init(); return PLENG; }
  function plFens() { const c = new Chess(), f = [c.fen()]; for (const u of PL.ucis) { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); f.push(c.fen()); } return f; }
  function plChess() { const c = new Chess(); for (const u of PL.ucis) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); return c; }
  async function plAnalyze(i, hard) {
    if (PL.P[i] && (!hard || PL.P[i].hard)) return PL.P[i];
    const eng = await plEngine(), fen = plFens()[i], tk = plToken;
    const r = await Analyzer.analyzePosition(eng, fen, hard ? ENG_DEPTH : PRE_DEPTH, 2, hard ? ENG_MS : PRE_MS);
    if (tk !== plToken) throw new Error("stale");
    r.hard = !!hard; PL.P[i] = r; plSave(); return r;
  }
  function plGame(over) {
    const c = plChess(), h = { Event: "Coached game", Site: "Game Review", Date: new Date().toISOString().slice(0, 10).replace(/-/g, "."), White: PL.side === "w" ? HERO : engLabel(), Black: PL.side === "b" ? HERO : engLabel(), Result: over ? PL.result || "*" : "*", TimeControl: "-" };
    for (const k in h) c.header(k, h[k]);
    return Analyzer.parseGame(c.pgn());
  }
  async function plReport(upto) { // a full review of the game so far (every position has its engine look)
    const game = plGame(PL.over), P = PL.P.slice(0, game.fens.length);
    for (let i = 0; i < game.fens.length; i++) if (!P[i]) P[i] = await plAnalyze(i, false);
    return Analyzer.buildReport(game, P, await getOpenings().catch(() => ({})), { depth: PRE_DEPTH, engineName: (PLENG && PLENG.name) || "Stockfish" });
  }
  const engLabel = () => PL.kind === "practice" ? `Stockfish (${levelOf(PL.level).name})` : "Stockfish (full strength)";
  const sideName = s => s === "w" ? "White" : "Black";
  function plBars() {
    const fen = plFens()[PL.ucis.length], mt = material(fen), es = PL.side === "w" ? "b" : "w";
    const mat = col => { const d = col === "w" ? mt.w - mt.k : mt.k - mt.w; return `<span class="material">${captured(fen, col)}${d > 0 ? " +" + d : ""}</span>`; };
    const eng = `<div class="avatar ${es}">SF</div><span class="pname">Stockfish</span><span class="pl-str">${PL.kind === "practice" ? `${levelOf(PL.level).name} · ${levelOf(PL.level).elo}` : "full strength"}</span>${mat(es)}`,
      me = `<div class="avatar ${PL.side}">${esc(HERO[0] || "Y")}</div><span class="pname">${esc(HERO)}</span><span class="pl-str">you · ${sideName(PL.side)}</span>${mat(PL.side)}`;
    bars(eng, me);
  }
  function openPlay() {
    const saved = !PL && plLoad();
    if (saved && saved.ucis) { PL = Object.assign({ feed: [], quiz: { asked: 0, first: 0 } }, saved); }
    if (!PL) return plSetup();
    plRender(); plStep();
  }
  function plSetup() {
    const el = document.getElementById("playPanel"); app.classList.add("pl-setup");
    flipped = false; drawBoard(new Chess().fen(), null, null, null, null); bars(sideBar("b", "Stockfish"), sideBar("w", "You"));
    let lv = "club"; try { lv = localStorage.getItem("gr-plevel") || "club"; } catch (e) { }
    const sides = kind => `<div class="pl-pick">${[["w", "White", "W"], ["b", "Black", "B"], ["r", "Random", "?"]].map(([k, l, a]) => `<button data-kind="${kind}" data-side="${k}"><span class="avatar ${k}">${a}</span>${l}</button>`).join("")}</div>`;
    el.innerHTML = `<div class="pl-intro"><h2>Play with a coach</h2><p>Two ways to play. Both games are saved as you go and open as a full review at the end.</p></div>
      <section class="pl-mode" style="--i:0"><div class="pl-mh"><b>Guided game</b><span class="pl-badge">vs full strength</span></div>
        <p>Every turn the coach shows you the best move and why, then asks you a quick question to make sure it clicked. Stockfish's replies are explained too.</p>${sides("guided")}</section>
      <section class="pl-mode" style="--i:1"><div class="pl-mh"><b>Practice game</b><span class="pl-badge">you choose the level</span></div>
        <p>Play on your own. Ask for a hint when you're stuck, undo a move to try again, and the coach grades each move after you play it.</p>
        <div class="pl-levels" role="radiogroup" aria-label="Difficulty">${LEVELS.map(l => `<button role="radio" aria-checked="${l.k === lv}" class="${l.k === lv ? "on" : ""}" data-lv="${l.k}"><b>${l.name}</b><span>${l.elo}</span></button>`).join("")}</div>${sides("practice")}</section>`;
    el.querySelectorAll("[data-lv]").forEach(b => b.onclick = () => { lv = b.dataset.lv; try { localStorage.setItem("gr-plevel", lv); } catch (e) { } el.querySelectorAll("[data-lv]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); }); });
    el.querySelectorAll("[data-side]").forEach(b => b.onclick = () => startPlay(b.dataset.side === "r" ? (Math.random() < .5 ? "w" : "b") : b.dataset.side, b.dataset.kind, lv));
    if (window.FX && FX.tilt) FX.tilt(".pl-mode", 3);
  }
  function startPlay(side, kind, level) { plToken++; PL = { kind: kind || "guided", level: level || "max", side, ucis: [], P: [], cls: {}, hints: 0, over: false, result: null, feed: [], quiz: { asked: 0, first: 0 } }; plSave(); plRender(); if (window.PLATFORM && PLATFORM.isPhone) window.scrollTo({ top: 0 }); plStep(); }
  window.startCoachedGame = side => { setMode("play"); if (!PL || PL.over || confirm("Start a new guided game? The one in progress will be dropped.")) startPlay(side, "guided", "max"); };
  function plRender() {
    const el = document.getElementById("playPanel"); app.classList.remove("pl-setup");
    flipped = PL.side === "b"; plBars();
    el.innerHTML = `<div class="pl-coach coach"><div class="coachface"><img src="${document.getElementById("coachimg").src}" width="32" height="32" alt=""></div><div class="bubble" id="plBubble"></div></div>
      <div class="pl-quiz" id="plQuiz" hidden></div>
      <div class="pl-actions">${PL.kind === "practice" ? `<button id="plHint" class="pl-hint">💡 Hint</button>` : ""}<button id="plBack" title="Take back your last move">↶ ${PL.kind === "practice" ? "Undo" : "Take back"}</button><button id="plResign">Resign</button><button id="plNew">New game</button></div>
      <div class="pl-moves" id="plMoves"></div><div class="pl-meta" id="plMeta"></div>`;
    document.getElementById("plBack").onclick = plTakeBack;
    const hb = document.getElementById("plHint"); if (hb) hb.onclick = plHint;
    document.getElementById("plResign").onclick = () => { if (!PL.over && confirm("Resign this game?")) plFinish(PL.side === "w" ? "0-1" : "1-0", "You resigned"); };
    document.getElementById("plNew").onclick = () => { if (PL.over || confirm("Start over? This game will be dropped.")) { plToken++; PL = null; plSave(); plSetup(); } };
    plMoves(); plDraw();
  }
  function plDraw(anim, marks, arrow) {
    const f = plFens(), i = PL.ucis.length, last = i ? PL.ucis[i - 1] : null; plBars();
    drawBoard(f[i], last, null, null, anim || null);
    if (marks && marks.length) drawMarks({ marks });
    if (arrow) overlay(arrowSVG(arrow));
  }
  function arrowSVG(u) { return `<g class="ov">${arrow(u.slice(0, 2), u.slice(2, 4), "#81b64c", 1)}</g>`; }
  function plMoves() {
    const box = document.getElementById("plMoves"); if (!box) return; const c = new Chess(); let s = "";
    PL.ucis.forEach((u, k) => { const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); const cls = (PL.cls || {})[k];
      s += `${k % 2 === 0 ? `<span class="pl-n">${k / 2 + 1}.</span>` : ""}<span class="pl-mv">${cls ? iconSVG(cls, 13) : ""}${esc(mv.san)}</span> `; });
    box.innerHTML = s || `<span class="pl-n">No moves yet</span>`; box.scrollLeft = box.scrollWidth;
    const q = PL.quiz; document.getElementById("plMeta").innerHTML = q.asked ? `Understood first try: <b>${q.first}/${q.asked}</b>` : "";
  }
  // the last two things that happened (your graded move, then Stockfish's reply), above whatever comes next
  // liveLast: the newest entry keeps its colours (its pieces are lit on the board); older ones go plain
  const recentFeed = liveLast => { const f = PL.feed.slice(-2).map((x, k, a) => liveLast && k === a.length - 1 ? x : x.replace(/class="hlm"/g, 'class="hlm old"'));
    return f.length ? f.join(`<div class="pl-sep"></div>`) + `<div class="pl-sep"></div>` : ""; };
  function say(html, cls) { const b = document.getElementById("plBubble"); if (!b) return; b.className = "bubble" + (cls ? " " + cls : ""); b.innerHTML = hz(html);
    // long feed: keep the newest lines (what just happened, what to do now) in view, like a chat
    b.scrollTop = b.scrollHeight; }
  async function plStep() {
    if (!PL || MODE !== "play") return;
    const c = plChess(), i = PL.ucis.length;
    if (c.game_over()) return plFinish(c.in_checkmate() ? (c.turn() === "w" ? "0-1" : "1-0") : "1/2-1/2", c.in_checkmate() ? "Checkmate" : c.in_stalemate() ? "Stalemate" : c.in_threefold_repetition() ? "Draw by repetition" : "Draw");
    if (PL.over) return plShowEnd();
    if (c.turn() === PL.side) return plYourTurn(i); else return plEngineTurn(i);
  }
  // ---- your turn: the coach shows the best move, asks why, then you play
  async function plYourTurn(i) {
    if (PL.kind === "practice") return plPracticeTurn(i);
    const tk = plToken; plBusy = true;
    const prev = recentFeed();
    say(`${prev}<span class="fx-shimmer">The coach is looking at the position…</span>`);
    let P; try { P = await plAnalyze(i, false); } catch (e) { return; }
    if (tk !== plToken || MODE !== "play") return;
    const fen = plFens()[i], best = P.lines[0], bu = best.uci[0];
    const W = Analyzer.whyBestM(fen, best.uci), reasons = Analyzer.reasonsOf(fen, best.uci);
    const sanBest = best.san[0], second = P.lines[1];
    const wp = s => PL.side === "w" ? winOf(s) : 100 - winOf(s);
    const gap = second ? Math.abs(wp(best.score) - wp(second.score)) : 0;
    const only = second && gap >= 15 ? ` It's the only good move here: the next best, <span class="mvw">${esc(sanWords(second.san[0]))}</span>, is a lot worse.` : "";
    const idea = best.san.length > 2 ? `<div class="bestline">The idea: ${lineWords(best.san, 3)}</div>` : "";
    const why = W.text ? markedWhy(W) : `It's a quiet move that keeps everything safe and improves your position.`;
    const guide = `${prev}<b class="pl-you">Your move.</b> The coach suggests <b><span class="mvw">${esc(sanWords(sanBest))}</span></b>. ${why}${only}${idea}`;
    say(guide); plDraw(null, W.marks, bu); plBusy = false;
    // the question: why is it the best move?
    const q = reasons.length ? plQuestion(fen, bu, reasons) : null;
    if (q) { PL.quiz.asked++; plMoves(); await plAsk(q, sanBest); if (tk !== plToken) return; }
    plDraw(null, W.marks, bu);
    say(`${guide}<div class="pl-go">Now play it on the board.</div>`);
    waitInput(fen, u => plYouMoved(i, u, P, W));
  }
  // practice: you just play; the coach looks along in the background for hints and grading
  function plPracticeTurn(i) {
    const tk = plToken, fen = plFens()[i], prev = recentFeed(true);
    PL.hint = 0;
    say(`${prev}<b class="pl-you">Your move.</b>${PL.ucis.length < 2 ? " Tap 💡 Hint whenever you're stuck." : ""}`);
    plDraw(null, PL.lastMarks);
    const hb = document.getElementById("plHint"); if (hb) { hb.disabled = false; FX.swap(hb, "💡 Hint"); }
    PL.pre = plAnalyze(i, false).catch(() => null);
    waitInput(fen, u => { if (hb) hb.disabled = true; PL.pre.then(Pre => { if (tk === plToken && Pre) plYouMoved(i, u, Pre, null); }); });
  }
  async function plHint() {
    if (!PL || PL.over || PL.kind !== "practice" || !INPUT) return;
    const i = PL.ucis.length, fen = plFens()[i], hb = document.getElementById("plHint"), inp = INPUT;
    FX.swap(hb, "Thinking…"); const P = await PL.pre; if (!P || INPUT !== inp) return;
    const best = P.lines[0], bu = best.uci[0], c = new Chess(fen), pc = c.get(bu.slice(0, 2)), PNM = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
    PL.hint = (PL.hint || 0) + 1; PL.hints = (PL.hints || 0) + 1; plSave();
    const prev = recentFeed();
    if (PL.hint === 1) { // nudge: which piece
      say(`${prev}<b class="pl-you">Hint:</b> look at your <span class="hlm" style="--mc:${MARKC[0]}">${PNM[pc.type]}</span>. What could it do?`);
      drawBoard(fen, PL.ucis.length ? PL.ucis[PL.ucis.length - 1] : null, null, null, null); drawMarks({ marks: [{ a: 0, b: 1, sqs: [bu.slice(0, 2)] }] }); overlay();
      FX.swap(hb, "💡 Show the move");
    } else { // the move and why
      const W = Analyzer.whyBestM(fen, best.uci);
      say(`${prev}<b class="pl-you">Hint:</b> try <b><span class="mvw">${esc(sanWords(best.san[0]))}</span></b>. ${W.text ? markedWhy(W) : ""}`);
      drawBoard(fen, PL.ucis.length ? PL.ucis[PL.ucis.length - 1] : null, null, null, null); if (W.marks.length) drawMarks(W); overlay(arrowSVG(bu));
      hb.disabled = true; FX.swap(hb, "💡 Used");
    }
    INPUT = inp; svg.classList.add("inputting");
  }
  function plQuestion(fen, bu, reasons) {
    const right = reasons[0], own = new Set(reasons.map(r => r.toLowerCase()));
    const c = new Chess(fen), legal = c.moves({ verbose: true }).filter(m => m.from + m.to !== bu.slice(0, 4));
    // tempting moves first: captures and checks, then the rest
    legal.sort((a, b) => ((b.captured ? 2 : 0) + (b.san.includes("+") ? 1 : 0)) - ((a.captured ? 2 : 0) + (a.san.includes("+") ? 1 : 0)) || Math.random() - .5);
    const wrong = [];
    for (const m of legal.slice(0, 24)) { if (wrong.length >= 3) break;
      for (const r of Analyzer.reasonsOf(fen, [m.from + m.to + (m.promotion || "")])) { const k = r.toLowerCase(); if (!own.has(k) && !wrong.some(w => w.toLowerCase() === k) && !/^takes back/.test(k)) { wrong.push(r); break; } } }
    const bm = new Chess(fen).move({ from: bu.slice(0, 2), to: bu.slice(2, 4), promotion: bu[4] || "q" }), all = new Chess(fen).moves({ verbose: true });
    const can = f => all.some(f), adv = p => p.color === "w" ? +p.to[1] >= 5 : +p.to[1] <= 4;
    const generic = [
      [!/^O-O/.test(bm.san) && can(x => x.flags.includes("k") || x.flags.includes("q")), "castles to get the king safe"],
      [!bm.san.includes("+") && can(x => x.san.includes("+")), "gives check to chase the king around"],
      [!(bm.piece === "q" && bm.captured === "q") && can(x => x.piece === "q" && x.captured === "q"), "trades queens to make the game simpler"],
      [!bm.captured && can(x => x.captured === "p"), "grabs a free pawn"],
      [bm.piece !== "p" && can(x => x.piece === "p" && adv(x) && !x.captured), "pushes a pawn closer to becoming a queen"]];
    for (const [ok, txt] of generic) { if (wrong.length >= 3) break; if (ok && !own.has(txt) && !wrong.includes(txt)) wrong.push(txt); }
    if (wrong.length < 2) return null;
    const opts = [right, ...wrong.slice(0, 3)].map(t => ({ t: "It " + t + ".", ok: t === right })).sort(() => Math.random() - .5);
    return { opts, why: reasons };
  }
  function plAsk(q, sanBest) {
    return new Promise(done => {
      const box = document.getElementById("plQuiz"); let tries = 0;
      box.hidden = false;
      box.innerHTML = `<div class="pl-qt">Why is <span class="mvw">${esc(sanWords(sanBest))}</span> the best move?</div>${q.opts.map((o, k) => `<button class="pl-opt" data-k="${k}">${esc(o.t)}</button>`).join("")}<div class="pl-qfb" id="plQfb"></div>`;
      box.querySelectorAll(".pl-opt").forEach(b => b.onclick = () => {
        const o = q.opts[+b.dataset.k]; tries++;
        if (o.ok) {
          b.classList.add("right"); if (tries === 1) { PL.quiz.first++; snd("move"); }
          document.getElementById("plQfb").innerHTML = `${FX.CHECK} ${tries === 1 ? "Exactly." : "That's it."}${q.why.length > 1 ? ` It also ${esc(q.why.slice(1, 3).join(", and "))}.` : ""}`;
          box.querySelectorAll(".pl-opt").forEach(x => x.disabled = true); plSave(); plMoves();
          setTimeout(() => { box.hidden = true; done(); }, 1100);
        } else {
          b.classList.add("wrong"); b.disabled = true; FX.shake && FX.shake(b);
          document.getElementById("plQfb").textContent = tries >= 2 ? "Not that one either. Look at what the highlighted pieces are doing." : "Not quite. That's what a different move would do. Try again.";
        }
      });
    });
  }
  async function plYouMoved(i, u, Pre, W) {
    const tk = plToken; PL.ucis.push(u); plSave();
    const fens = plFens(); plDraw(animFor(u, fens[i], false)); plMoves();
    const mv = new Chess(fens[i]).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); snd(mv.san.includes("+") ? "check" : mv.captured ? "capture" : "move");
    say(`<span class="fx-shimmer">${PL.kind === "practice" ? "The coach is checking your move…" : "Stockfish is thinking…"}</span>`);
    try { await plAnalyze(i + 1, PL.kind !== "practice" || !levelOf(PL.level).o); } catch (e) { return; }
    if (tk !== plToken) return;
    let D; try { D = await plReport(); } catch (e) { return; }
    const m = D.moves[i]; (PL.cls = PL.cls || {})[i] = m.cls; plMoves();
    const followed = PL.kind === "guided" && u.slice(0, 4) === Pre.lines[0].uci[0].slice(0, 4);
    const label = { brilliant: "Brilliant!", great: "Great move!", best: "Best move.", excellent: "Excellent.", good: "Good.", book: "Book move.", inaccuracy: "Inaccuracy.", mistake: "Mistake.", blunder: "Blunder.", miss: "Missed win.", forced: "Only move." }[m.cls] || "";
    const marks = (m.marks || []).concat(autoMarks(m.why || "", fens[i + 1], u, PL.side)).slice(0, 3);
    let txt = `<b>${iconSVG(m.cls, 16)} ${label}</b> `;
    txt += followed ? `You played the coach's move.` : `${markedWhy({ why: m.why || "", marks })}`;
    PL.feed.push(txt); plSave();
    drawBoard(fens[i + 1], u, m.cls, null, null); PL.lastMarks = followed ? [] : marks; if (!followed) drawMarks({ marks });
    if (plChess().game_over()) { say(txt); setTimeout(() => { if (tk === plToken) plStep(); }, 700); return; }
    if (["mistake", "blunder", "miss"].includes(m.cls) && !PL.over) {
      if (m.cls === "blunder") shake();
      say(`${txt}<div class="pl-choice"><button class="green" id="plRetry">↶ ${PL.kind === "practice" ? "Undo" : "Take it back"} and try again</button><button id="plKeep">Keep playing</button></div>`);
      document.getElementById("plRetry").onclick = plTakeBack;
      document.getElementById("plKeep").onclick = () => plEngineTurn(i + 1);
      return;
    }
    say(txt); setTimeout(() => { if (tk === plToken && MODE === "play") plEngineTurn(i + 1); }, 650);
  }
  // ---- Stockfish's turn: it plays its best move and the coach explains the idea
  async function plEngineTurn(i) {
    if (plChess().game_over()) return plStep();
    const tk = plToken; let P;
    say(`${recentFeed(true).replace(/(<div class="pl-sep"><\/div>)$/, "") + (PL.feed.length ? `<div class="pl-sep"></div>` : "")}<span class="fx-shimmer">Stockfish is thinking…</span>`);
    const lv = PL.kind === "practice" ? levelOf(PL.level) : null;
    try { P = await plAnalyze(i, !(lv && lv.o)); } catch (e) { return; }
    if (tk !== plToken || MODE !== "play") return;
    const fens = plFens();
    let u = P.lines[0].uci[0];
    if (lv && lv.o) { try { const eng = await plEngine(); u = await eng.pick(fens[i], lv.o) || u; } catch (e) { } if (tk !== plToken) return; }
    if (!u || u === "(none)") return plStep();
    const line = u === P.lines[0].uci[0] ? P.lines[0].uci : [u];
    const W = Analyzer.whyBestM(fens[i], line);
    const mv = new Chess(fens[i]).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" });
    PL.ucis.push(u); plSave();
    plDraw(animFor(u, fens[i], false)); plMoves(); snd(mv.san.includes("#") ? "end" : mv.san.includes("+") ? "check" : mv.captured ? "capture" : "move");
    PL.lastMarks = W.marks; setTimeout(() => drawMarks({ marks: W.marks }), 230);
    PL.feed.push(`<b class="pl-sf">Stockfish:</b> <span class="mvw">${esc(sanWords(mv.san))}</span>. ${W.text ? markedWhy(W) : i < 12 ? "A normal opening move." : "A quiet move that tidies up its position."}`); plSave();
    setTimeout(() => { if (tk === plToken) plStep(); }, 450);
  }
  function plTakeBack() {
    if (!PL || PL.over) return; plToken++; INPUT = null; svg.classList.remove("inputting");
    // back to your last turn: drop Stockfish's reply and your move
    let n = PL.ucis.length; if (!n) return;
    const yourTurnAt = k => (k % 2 === 0) === (PL.side === "w");
    n--; while (n > 0 && !yourTurnAt(n)) n--;
    if (!yourTurnAt(n)) return;
    PL.undos = (PL.undos || 0) + 1;
    try { // the move you took back becomes a puzzle
      const fen = plFens()[n], Pn = PL.P[n], played = PL.ucis[n];
      if (Pn && Pn.lines && Pn.lines[0] && Pn.lines[0].uci[0] && Pn.lines[0].uci[0].slice(0, 4) !== played.slice(0, 4)) {
        const wtm = fen.split(" ")[1] === "w", L = Pn.lines[0], san = new Chess(fen).move({ from: played.slice(0, 2), to: played.slice(2, 4), promotion: played[4] || "q" }).san;
        const pz = { id: "cg:" + fen.split(" ").slice(0, 4).join(" "), src: "fix", game: "a coached game", fen, side: wtm ? "w" : "b", best: L.uci[0], line: L.uci, lineSan: L.san,
          score: pov(L.score, wtm), alts: Pn.lines.map(l => ({ uci: l.uci[0], score: pov(l.score, wtm) })), prompt: `In a coached game you played ${san} here and took it back. Find the best move.`,
          title: "Fix your mistake", theme: "From your games", strict: false, date: new Date().toISOString().slice(0, 10) };
        const X = JSON.parse(localStorage.getItem("gr-pzx") || "[]").filter(p => p.id !== pz.id); X.unshift(pz); localStorage.setItem("gr-pzx", JSON.stringify(X.slice(0, 200)));
        if (window.resetPuzzles) resetPuzzles();
      }
    } catch (e) { }
    PL.ucis = PL.ucis.slice(0, n); PL.P = PL.P.slice(0, n + 1); PL.feed.push(`<i>Took back. Let's look at it again.</i>`); if (PL.cls) for (const k in PL.cls) if (+k >= n) delete PL.cls[k];
    plSave(); plRender(); plStep();
  }
  async function plFinish(result, how) {
    plToken++; INPUT = null; svg.classList.remove("inputting");
    PL.over = true; PL.result = result; PL.how = how; plSave();
    const me = PL.side === "w" ? "1-0" : "0-1", outcome = result === "1/2-1/2" ? "draw" : result === me ? "win" : "loss";
    say(`<b>${esc(how)}.</b> ${PL.undos ? `${PL.undos} undo${PL.undos === 1 ? "" : "s"}. ` : ""}${outcome === "win" ? `You beat Stockfish${PL.kind === "practice" ? ` on ${levelOf(PL.level).name}` : " at full strength"}!` : outcome === "draw" ? (PL.kind === "practice" ? "A draw. Solid." : "A draw against the strongest engine. That's a real result.") : "Stockfish wins this one."} <span class="fx-shimmer">Opening your review…</span>`);
    if (outcome === "win" && FX.confetti) FX.confetti(document.getElementById("board"));
    try {
      const D = await plReport();
      D.meta.coached = { kind: PL.kind || "guided", level: PL.kind === "practice" ? levelOf(PL.level).name : "Full strength", levelKey: PL.level, side: PL.side, undos: PL.undos || 0, hints: PL.hints || 0, asked: PL.quiz.asked, first: PL.quiz.first, outcome };
      PL.D = D; libAdd(D); try { logGame(D); } catch (e) { } plSave();
      // straight into the full review, starting with the debrief
      setTimeout(() => { if (MODE === "play" && PL && PL.D === D) { setMode("review"); loadGame(D); } }, 1600);
      plShowEnd();
    } catch (e) { plShowEnd(); }
  }
  function plShowEnd() {
    const D = PL.D, s = PL.side === "w" ? 0 : 1, q = PL.quiz;
    say(`<b>${esc(PL.how || "Game over")}.</b> ${D ? `Your accuracy: <b>${D.accuracy[s]}%</b>. ` : ""}${PL.undos ? `Undos: ${PL.undos}. ` : ""}${PL.kind === "practice" ? `Level: ${levelOf(PL.level).name}. Hints used: ${PL.hints || 0}.` : q.asked ? `You understood <b>${q.first} of ${q.asked}</b> coach moves on the first try.` : ""}
      <div class="pl-choice">${D ? `<button class="green" id="plOpen">Open the full review</button>` : ""}<button id="plAgain">Play again</button></div>`);
    const o = document.getElementById("plOpen"); if (o) o.onclick = () => { setMode("review"); loadGame(PL.D); };
    document.getElementById("plAgain").onclick = () => { const side = PL.side; startPlay(side, PL.kind, PL.level); };
  }
  window.playState = () => PL;

  // restore last mode
  // the app always opens on the home screen; nothing to restore here
  window.setMode = setMode;
  window.lessonState = () => LS && LS.lesson ? { id: LS.lesson.id, line: LS.line, k: LS.k } : null;
  window.resumeLesson = st => { const l = T.lessons.find(x => x.id === st.id); if (!l) return; openLesson(l); LS.line = st.line || "main"; LS.k = st.k || 0; renderLesson(true); showPos(); };
  window.__pzCur = () => PZ.cur;
})();
