/* Game Review analyzer: PGN -> engine analysis -> chess.com-style report.
   Needs global Chess (chess.js 0.10.x). Engine is any object with analyze(fen, depth, multipv) -> Promise<[{score:{cp}|{mate}, uci:[...]}]> (side-to-move POV). */
(function (root) {
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const FILES = "abcdefgh";

  // ---------- PGN intake ----------
  function cleanPGN(text) {
    let t = (text || "").replace(/\r/g, "").replace(/ /g, " ").trim();
    // first game only
    const parts = t.split(/\n\s*\n(?=\[Event )/);
    t = parts[0];
    // strip move annotations like Nf3!? e4?? (keep +/#)
    t = t.replace(/([a-hNBRQKO1-8=+#])[!?]+/g, "$1");
    t = t.replace(/\$\d+/g, "");
    // chess.com sometimes inserts "1... " after comments; chess.js handles it.
    if (!/^\s*\[/.test(t) && /^\s*\d/.test(t) === false && /^[a-hNBRQKO]/.test(t)) t = "1. " + t; // bare SAN list without numbers
    return t;
  }
  function parseClocks(text) {
    const out = [];
    const re = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g;
    let m;
    while ((m = re.exec(text))) out.push(+m[1] * 3600 + +m[2] * 60 + +m[3]);
    return out;
  }
  function parseGame(text) {
    const raw = text;
    const t = cleanPGN(text);
    const c = new Chess();
    let ok = c.load_pgn(t, { sloppy: true });
    if (!ok) {
      // try: plain move list with numbers but without headers and odd spacing
      const body = t.replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\s+/g, " ").trim();
      ok = c.load_pgn(body, { sloppy: true });
      if (!ok) {
        // locate first illegal move for a helpful error
        const toks = body.replace(/\d+\.(\.\.)?/g, " ").replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, "").split(/\s+/).filter(Boolean);
        const d = new Chess();
        for (let i = 0; i < toks.length; i++) {
          if (!d.move(toks[i], { sloppy: true })) {
            const n = Math.floor(i / 2) + 1;
            throw new Error(`Couldn't read move ${n}${i % 2 ? "..." : "."} "${toks[i]}". Check the PGN is complete and unedited.`);
          }
        }
        throw new Error("Couldn't read that game. Paste the full PGN (headers + moves) or a move list like 1. e4 e5 2. Nf3 …");
      }
    }
    const hist = c.history({ verbose: true });
    if (!hist.length) throw new Error("No moves found in that text.");
    const headers = c.header();
    const startFen = headers.FEN || new Chess().fen();
    const b = new Chess(startFen);
    const fens = [b.fen()], moves = [];
    for (const h of hist) {
      const mv = b.move({ from: h.from, to: h.to, promotion: h.promotion });
      moves.push({ san: mv.san, uci: mv.from + mv.to + (mv.promotion || ""), flags: mv.flags, captured: mv.captured, piece: mv.piece, color: mv.color });
      fens.push(b.fen());
    }
    // clocks -> seconds spent per ply
    let clocks = null;
    const ck = parseClocks(raw);
    if (ck.length === moves.length) {
      const tc = (headers.TimeControl || "").match(/^(\d+)(?:\+(\d+))?/);
      const base = tc ? +tc[1] : ck[0], inc = tc && tc[2] ? +tc[2] : 0;
      const last = [base, base];
      clocks = ck.map((v, i) => { const s = i % 2; const spent = Math.max(0, last[s] - v + inc); last[s] = v; return { left: v, spent: Math.round(spent * 10) / 10 }; });
    }
    const fill = (k, v) => { if (!headers[k] || headers[k] === "?") headers[k] = v; };
    fill("White", "White"); fill("Black", "Black"); fill("Result", "*");
    if (!headers.Termination) {
      if (b.in_checkmate()) headers.Termination = `${b.turn() === "w" ? headers.Black : headers.White} won by checkmate`;
      else if (b.in_stalemate()) headers.Termination = "Draw by stalemate";
      else if (b.in_draw()) headers.Termination = "Draw";
      else headers.Termination = headers.Result === "1-0" ? `${headers.White} won` : headers.Result === "0-1" ? `${headers.Black} won` : headers.Result === "1/2-1/2" ? "Draw" : "Game unfinished";
    }
    return { headers, startFen, fens, moves, clocks, pgn: raw.trim() };
  }

  // ---------- board helpers ----------
  function boardMap(fen) {
    const rows = fen.split(" ")[0].split("/"), b = {};
    rows.forEach((r, ri) => { let f = 0; for (const ch of r) { if (/\d/.test(ch)) f += +ch; else { b[FILES[f] + (8 - ri)] = ch; f++; } } });
    return b;
  }
  const isW = ch => ch === ch.toUpperCase();
  function attackers(b, sq, white) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1, out = [];
    const at = (ff, rr) => (ff >= 0 && ff < 8 && rr >= 0 && rr < 8) ? FILES[ff] + (rr + 1) : null;
    const own = (s, types) => { const p = b[s]; return p && isW(p) === white && types.includes(p.toLowerCase()); };
    for (const [df, dr] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) { const s = at(f + df, r + dr); if (s && own(s, "n")) out.push(s); }
    for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) { if (!df && !dr) continue; const s = at(f + df, r + dr); if (s && own(s, "k")) out.push(s); }
    const pr = white ? r - 1 : r + 1; for (const df of [-1, 1]) { const s = at(f + df, pr); if (s && own(s, "p")) out.push(s); }
    const rays = [[1, 0, "rq"], [-1, 0, "rq"], [0, 1, "rq"], [0, -1, "rq"], [1, 1, "bq"], [1, -1, "bq"], [-1, 1, "bq"], [-1, -1, "bq"]];
    for (const [df, dr, types] of rays) { let ff = f + df, rr = r + dr; while (true) { const s = at(ff, rr); if (!s) break; if (b[s]) { if (own(s, types)) out.push(s); break; } ff += df; rr += dr; } }
    return out;
  }
  function isSac(fen, uci) {
    const before = boardMap(fen), from = uci.slice(0, 2), to = uci.slice(2, 4);
    if (uci.length > 4) return false;
    const pc = before[from]; if (!pc) return false;
    const t = pc.toLowerCase(); if (t === "p" || t === "k") return false;
    const capv = before[to] ? VAL[before[to].toLowerCase()] : 0;
    const c = new Chess(fen); c.move({ from, to, promotion: "q" });
    const b = boardMap(c.fen()), me = isW(pc), v = VAL[t];
    const att = attackers(b, to, !me);
    if (!att.length) return false;
    const minatt = Math.min(...att.map(s => VAL[b[s].toLowerCase()] || 100));
    const defended = attackers(b, to, me).length > 0;
    return (!defended && v - capv >= 2) || (minatt < v && v - capv >= 2);
  }

  // ---------- scoring ----------
  const winPct = s => {
    if ("mate" in s) { if (s.mate === 0) return s.winner === "w" ? 100 : s.winner === "b" ? 0 : 50; return s.mate > 0 ? 100 : 0; }
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1);
  };
  const pov = (w, white) => white ? w : 100 - w;
  function fmt(s) {
    if ("mate" in s) { if (s.mate === 0) return s.winner === "w" ? "1-0" : s.winner === "b" ? "0-1" : "½-½"; return (s.mate > 0 ? "M" : "-M") + Math.abs(s.mate); }
    const v = s.cp / 100; if (Math.abs(v) < 0.05) return "0.0"; return (v > 0 ? "+" : "") + v.toFixed(1);
  }
  function toWhite(score, whiteToMove) {
    if ("mate" in score) return { mate: whiteToMove ? score.mate : -score.mate };
    return { cp: whiteToMove ? score.cp : -score.cp };
  }
  function sanLine(fen, ucis) {
    const c = new Chess(fen), out = [];
    for (const u of ucis) { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (!m) break; out.push(m.san); }
    return out;
  }


  // ---------- explanations ----------
  const PN = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  function matOf(fen) { const b = boardMap(fen); let w = 0, k = 0; for (const s in b) { const v = VAL[b[s].toLowerCase()]; if (isW(b[s])) w += v; else k += v; } return { w, b: k }; }
  function applyLine(fen, ucis, n) {
    const c = new Chess(fen); const fens = [fen]; const caps = [];
    for (let i = 0; i < Math.min(n, ucis.length); i++) { const u = ucis[i]; const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); if (!m) break; fens.push(c.fen()); caps.push(!!m.captured); }
    return { fens, caps };
  }
  // material balance (for `white`) after the line settles (stops after two quiet plies)
  function settledBalance(fen, ucis, white) {
    const { fens, caps } = applyLine(fen, ucis, 8);
    let idx = fens.length - 1;
    for (let k = 1; k < fens.length; k++) { if (k >= 2 && !caps[k - 1] && !caps[k - 2]) { idx = k; break; } }
    const m = matOf(fens[idx]); return white ? m.w - m.b : m.b - m.w;
  }
  const balance = (fen, white) => { const m = matOf(fen); return white ? m.w - m.b : m.b - m.w; };
  function hanging(b, sq) {
    const p = b[sq]; if (!p) return false; const me = isW(p), v = VAL[p.toLowerCase()];
    const att = attackers(b, sq, !me); if (!att.length) return false;
    const def = attackers(b, sq, me).length;
    const minatt = Math.min(...att.map(s => VAL[b[s].toLowerCase()] || 100));
    return !def || minatt < v;
  }
  function pinFrom(b, sq) {
    const p = b[sq]; if (!p) return null; const t = p.toLowerCase(); const me = isW(p);
    const dirs = t === "r" ? [[1,0],[-1,0],[0,1],[0,-1]] : t === "b" ? [[1,1],[1,-1],[-1,1],[-1,-1]] : t === "q" ? [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] : [];
    const f0 = FILES.indexOf(sq[0]), r0 = +sq[1] - 1;
    for (const [df, dr] of dirs) {
      let f = f0 + df, r = r0 + dr, first = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const s = FILES[f] + (r + 1), q = b[s];
        if (q) {
          if (isW(q) === me) break;
          if (!first) first = s;
          else { const v1 = VAL[b[first].toLowerCase()], v2 = q.toLowerCase() === "k" ? 100 : VAL[q.toLowerCase()];
            if (v2 > v1 && v1 >= 3 && v2 >= 5 && b[first].toLowerCase() !== "k") return { pinned: first, behind: s }; break; }
        }
        f += df; r += dr;
      }
    }
    return null;
  }
  function isPassed(b, sq, white) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    for (let ff = f - 1; ff <= f + 1; ff++) { if (ff < 0 || ff > 7) continue;
      for (let rr = white ? r + 1 : r - 1; white ? rr < 8 : rr >= 0; rr += white ? 1 : -1) { const p = b[FILES[ff] + (rr + 1)]; if (p && p.toLowerCase() === "p" && isW(p) !== white) return false; } }
    return true;
  }
  const nm = (b, sq) => `${PN[b[sq].toLowerCase()]} on ${sq}`;
  // facts about what a move does
  function facts(fen, uci, phase) {
    const c = new Chess(fen); const wtm = c.turn() === "w";
    const before = boardMap(fen);
    const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" }); if (!mv) return {};
    const after = boardMap(c.fen()), to = mv.to, from = mv.from, me = wtm, F = { san: mv.san, to };
    F.mate = c.in_checkmate(); F.check = c.in_check();
    if (mv.captured) F.capture = PN[mv.captured] + " on " + to;
    if (mv.promotion) F.promo = PN[mv.promotion];
    if (mv.flags.includes("k") || mv.flags.includes("q")) { F.castle = true;
      // "connects the rooks" only if there are two rooks on the back rank with nothing between them
      const rank = mv.color === "w" ? "1" : "8", rs = [];
      for (const f of "abcdefgh") { const pc = c.get(f + rank); if (pc && pc.type === "r" && pc.color === mv.color) rs.push(f); }
      F.rooksLinked = rs.length === 2 && [..."abcdefgh"].slice("abcdefgh".indexOf(rs[0]) + 1, "abcdefgh".indexOf(rs[1])).every(f => !c.get(f + rank)); }
    // targets attacked by the moved piece
    const tgt = [];
    const tc = new Chess(c.fen().replace(wtm ? " b " : " w ", wtm ? " w " : " b ")); // pretend it's our move again
    for (const m of tc.moves({ verbose: true })) {
      if (m.from !== to || !m.captured) continue;
      const tv = m.captured === "k" ? 100 : VAL[m.captured], mvv = VAL[mv.piece] || 0;
      if (m.captured === "k" || tv > mvv || !attackers(after, m.to, !me).length) tgt.push(m.to);
    }
    // the king is never a capture target in chess.js; add check as a target
    if (F.check) { const ks = Object.keys(after).find(s => after[s] === (me ? "k" : "K")); if (ks && attackers(after, ks, me).includes(to)) tgt.unshift(ks); }
    for (let k = tgt.length - 1; k >= 0; k--) if (tgt.indexOf(tgt[k]) !== k) tgt.splice(k, 1);
    if (tgt.length >= 2 && !hanging(after, to)) F.fork = tgt.slice(0, 2).map(s => nm(after, s));
    else if (tgt.length === 1 && !F.check && !hanging(after, to)) { if (after[tgt[0]].toLowerCase() === "p") F.pressures = tgt[0]; else F.attacks = nm(after, tgt[0]); }
    const pin = ["b", "r", "q"].includes(mv.piece) ? pinFrom(after, to) : null;
    if (pin && !hanging(after, to)) F.pin = { pinned: nm(after, pin.pinned), behind: nm(after, pin.behind) };
    // saves a piece that was in danger
    F.evades = new Chess(fen).in_check();
    if (mv.piece !== "k" && hanging(before, from) && !hanging(after, to) && mv.piece !== "p") F.escapes = PN[mv.piece];
    else { const saved = Object.keys(before).find(s => isW(before[s]) === me && s !== from && before[s].toLowerCase() !== "k" && before[s].toLowerCase() !== "p" && hanging(before, s) && after[s] === before[s] && !hanging(after, s));
      if (saved) { if (mv.captured && attackers(before, saved, !me).includes(to)) F.removesThreat = nm(before, saved); else F.defends = nm(before, saved); } }
    // positional
    if (phase === "opening" && "nb".includes(mv.piece) && (from[1] === "1" || from[1] === "8")) F.develops = PN[mv.piece];
    if (mv.piece === "p" && "de".includes(to[0]) && ["4", "5"].includes(to[1])) F.center = true;
    if (mv.piece === "p" && isPassed(after, to, me) && phase !== "opening") F.passed = to;
    const centr = sq => { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5)); };
    if (mv.piece === "k" && phase === "endgame" && !F.castle && !F.evades && centr(to) < centr(from)) F.kingActive = true;
    if (mv.piece === "k" && phase !== "endgame" && !F.castle) F.kingMove = true;
    F.hangsSelf = hanging(after, to) && mv.piece !== "p" && mv.piece !== "k";
    return F;
  }
  // ---- marks: a phrase in the coach's text tied to squares on the board ("wins two pawns" → those two pawns).
  // While a move is being explained, a marked phrase carries invisible markers; unmark() turns them into offsets.
  let MKS = [];
  const mark = (text, sqs) => { sqs = [...new Set((sqs || []).filter(Boolean))]; if (!sqs.length) return text; MKS.push(sqs); return `\u0001${MKS.length - 1}\u0002${text}\u0003`; };
  const sqOf = s => (String(s || "").match(/ on ([a-h][1-8])$/) || [])[1];
  function unmark(s) {
    const marks = [], re = /\u0001(\d+)\u0002([^\u0003]*)\u0003/g; let out = "", last = 0, m;
    while ((m = re.exec(s))) { out += s.slice(last, m.index); const a = out.length; out += m[2]; marks.push({ a, b: out.length, sqs: MKS[+m[1]] }); last = re.lastIndex; }
    return { text: out + s.slice(last), marks };
  }
  // where `white` wins and loses material along a line, until the captures stop
  function lineCaps(fen, ucis, white) {
    const c = new Chess(fen), won = [], lost = []; let quiet = 0;
    for (let k = 0; k < Math.min(8, (ucis || []).length); k++) {
      const u = ucis[k], mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); if (!mv) break;
      if (mv.captured) { ((mv.color === "w") === white ? won : lost).push(mv.flags.includes("e") ? mv.to[0] + mv.from[1] : mv.to); quiet = 0; }
      else if (k >= 1 && ++quiet >= 2) break;
    }
    return { won, lost };
  }
  function goodReasons(F) {
    const r = [];
    const short = x => x.replace(/ on [a-h][1-8]$/, "");
    if (F.fork) r.push(F.fork[0].startsWith("king") ? `checks the king and hits ${mark(`the ${short(F.fork[1])}`, [sqOf(F.fork[1])])} at the same time` : `forks ${mark(`the ${short(F.fork[0])} and the ${short(F.fork[1])}`, F.fork.map(sqOf))} — two targets at once`);
    if (F.pin) r.push(`pins ${mark(`the ${short(F.pin.pinned)}`, [sqOf(F.pin.pinned)])} — it can't move without exposing ${mark(`the ${short(F.pin.behind)}`, [sqOf(F.pin.behind)])}`);
    if (F.promo) r.push(`makes a new ${F.promo}`);
    if (F.evades && !F.capture) r.push("gets out of check");
    if (F.escapes) r.push(`moves ${mark(`the ${F.escapes}`, [F.to])} to safety`);
    if (F.defends) r.push(`protects ${mark(`the ${short(F.defends)}`, [sqOf(F.defends)])}`);
    if (F.removesThreat) r.push(`gets rid of the piece that was attacking ${mark(`the ${short(F.removesThreat)}`, [sqOf(F.removesThreat)])}`);
    if (F.attacks) r.push(`goes after ${mark(`the ${short(F.attacks)}`, [sqOf(F.attacks)])}`);
    if (F.castle) r.push(F.rooksLinked ? "gets the king safe and connects the rooks" : "gets the king safe");
    if (F.develops) r.push(`gets the ${F.develops} into the game`);
    if (F.center) r.push("grabs space in the middle of the board");
    if (F.passed) r.push(`pushes ${mark("a free pawn", [F.passed])} closer to becoming a queen`);
    if (F.kingActive) r.push("brings the king into the fight — kings are strong in endgames");
    if (F.pressures && !r.length) r.push(`puts pressure on ${mark(`the ${F.pressures} pawn`, [F.pressures])}`);
    if (F.check && !r.length) r.push("gives check to keep up the pressure");
    return r;
  }
  const cap = s => !s || /^[a-h][1-8x]/.test(s) ? s : s[0].toUpperCase() + s.slice(1);
  const mateIn = s => "mate" in s && s.mate !== 0 ? Math.abs(s.mate) : null;
  const amt = x => x >= 9 ? "a queen" : x >= 5 ? "a rook" : x >= 3 ? "a piece" : x >= 2 ? "two pawns" : "a pawn";
  const finish = parts => parts.filter(Boolean).map(p => { p = cap(p.trim()); return /[.!?]$/.test(p) ? p : p + "."; }).join(" ");

  function explainMove(i, ctx) {
    const { moves, P, out, OP, phase, fens } = ctx;
    MKS = [];
    const m = moves[i], o = out[i], white = o.white, side = white ? "White" : "Black", opp = white ? "Black" : "White";
    const p = P[i], next = P[i + 1], best = p.lines[0], reply = next.lines[0];
    const F = facts(fens[i], m.uci, phase[i]);
    // the suggested move takes the queen and the queen gets taken back: that's a trade, not a hanging queen
    const tradesQ = ln => { try { const c = new Chess(fens[i]), a = ln && ln[0], b = ln && ln[1]; if (!a || !b) return false;
      const tq = c.get(a.slice(2, 4)), mq = c.get(a.slice(0, 2)); if (!tq || tq.type !== "q" || !mq || mq.type !== "q") return false;
      return b.slice(2, 4) === a.slice(2, 4); } catch (e) { return false; } };
    const bestWhy = br => { if (best && tradesQ(best.uci)) { const up = rank(best.score) >= 2;
      return [up ? "trades the queens off — when you're ahead, swapping pieces makes the win much easier" : "trades the queens off", ...br.filter(x => !/gives check/.test(x))]; } return br; };
    // where the mover stands, -3..3
    const rank = sc => { if ("mate" in sc) { if (sc.mate === 0) return 3; return ((sc.mate > 0) === white) ? 4 : -4; }
      const cp = white ? sc.cp : -sc.cp, a = Math.abs(cp), g = a < 50 ? 0 : a < 150 ? 1 : a < 300 ? 2 : 3; return cp > 0 ? g : -g; };
    const feel = r => ({ 4: "able to force checkmate", 3: "winning big", 2: "clearly ahead", 1: "a little ahead", 0: "even", "-1": "a little behind", "-2": "clearly behind", "-3": "losing", "-4": "getting checkmated" })[r];
    const status = sc => { const r = rank(sc);
      if (r === 4) return `${side} can now force checkmate!`; if (r === -4) return `${opp} can now force checkmate.`;
      if (r === 0) return "It's about even.";
      const who = r > 0 ? side : opp, a = Math.abs(r);
      return a === 3 ? `${who} is way ahead.` : a === 2 ? `${who} is clearly better.` : `${who} is a little better.`; };
    const balBefore = balance(fens[i], white);
    const afterPlayed = reply ? settledBalance(fens[i + 1], reply.uci, white) : balance(fens[i + 1], white);
    const afterBest = best ? settledBalance(fens[i], best.uci, white) : afterPlayed;
    const swing = afterPlayed - balBefore, bestSwing = afterBest - balBefore;
    const playedCaps = lineCaps(fens[i], [m.uci].concat(reply ? reply.uci : []), white), bestCaps = best ? lineCaps(fens[i], best.uci, white) : { won: [], lost: [] };
    const sMate = mateIn(next.score), forMe = sMate && ((next.score.mate > 0) === white);
    const bF = best ? facts(fens[i], best.uci[0], phase[i]) : {};
    const rF = reply ? facts(fens[i + 1], reply.uci[0], phase[i + 1] || phase[i]) : {};
    if (F.mate) return "Checkmate! Game over.";
    if (o.cls === "book") { const op = OP[i].opening; return `A normal opening move${op ? ` (${op.name})` : ""}.`; }
    if (o.cls === "forced") return "The only move possible here.";
    const pm = mateIn(p.score);
    if (pm && (p.score.mate > 0) !== white) {
      if (o.cls === "best") return finish([`Nothing could save the game here — ${opp} can force checkmate no matter what`, "This holds on as long as possible"]);
      return finish([`Nothing could save the game here — ${opp} can force checkmate no matter what`, best && best.uci[0] !== m.uci ? `${best.san[0]} would have lasted a little longer` : ""]);
    }
    const bad = ["inaccuracy", "mistake", "blunder", "miss"].includes(o.cls);
    const prevBal = i > 0 ? balance(fens[i - 1], white) : balBefore;
    const prevCap = i > 0 && !!moves[i - 1].captured;
    if (!bad) {
      const r = [];
      if (forMe) r.push(`keeps the checkmate coming (mate in ${sMate})`);
      const net = afterPlayed - Math.max(prevBal, balBefore);
      if (!forMe && prevCap && balBefore < prevBal && F.capture) r.push(net >= 1 ? `wins the material back, and then some` : "takes back what was just lost");
      else if (swing >= 2 && !forMe) {
        const myCp = "cp" in next.score ? (white ? next.score.cp : -next.score.cp) : 999;
        r.push(`wins ${mark(amt(swing), playedCaps.won)}${myCp < 100 ? `, but ${opp} gets some play in return` : ""}`);
      } else if (F.capture && swing >= 0 && !forMe) r.push(prevCap && m.uci.slice(2, 4) === moves[i - 1].uci.slice(2, 4) ? `takes back ${mark(`the ${F.capture.split(" on ")[0]}`, [sqOf(F.capture)])}` : `takes ${mark(`the ${F.capture.split(" on ")[0]}`, [sqOf(F.capture)])}`);
      r.push(...goodReasons(F).filter(x => !(F.capture && x.startsWith("gives check"))));
      const parts = [];
      if (o.cls === "great" && p.lines[1]) {
        const alt = p.lines[1], am = mateIn(alt.score), altLoses = am && ((alt.score.mate > 0) !== white);
        parts.push("The only good move here!");
        parts.push(altLoses ? `Anything else, like ${alt.san[0]}, gets checkmated` : `Other moves, like ${alt.san[0]}, would have thrown the advantage away`);
      }
      if (o.cls === "brilliant") parts.push(`Wow — a real sacrifice! The ${PN[m.piece]} can be taken, but that works out for ${side}`);
      if (!r.length) { const fu = reply && reply.san[1]; r.push(fu ? `quietly improves the position and gets ready for ${fu}` : "keeps everything safe"); }
      parts.push(`It ${r[0]}${r[1] ? `, and ${r[1]}` : ""}`);
      if (!["best", "great", "brilliant"].includes(o.cls) && best && best.uci[0] !== m.uci) {
        const bm = mateIn(best.score), br = bestWhy(goodReasons(bF).filter(x => !r.includes(x)));
        if (bm === 1) parts.push(`So close — ${best.san[0]} was checkmate right away!`);
        else if (bm && (best.score.mate > 0) === white) parts.push(`${best.san[0]} would have checkmated faster`);
        else parts.push(`${best.san[0]} was a tiny bit better${br.length ? ` — it ${br[0]}` : ""}`);
      }
      parts.push(status(next.score));
      return finish(parts);
    }
    // ---- mistakes
    const qTrade = (() => { if (!reply) return false; const { fens: fs } = applyLine(fens[i + 1], reply.uci, 3); const q = f => (f.split(" ")[0].match(/[qQ]/g) || []).length;
      return q(fens[i]) >= 2 && q(fs[fs.length - 1]) <= q(fens[i]) - 2; })();
    let wrong = "";
    if (sMate && !forMe) wrong = `Careful! This lets ${opp} force checkmate in ${sMate}`;
    else if (qTrade && o.w_before >= 65) wrong = `Trading queens here lets ${opp} off the hook — ${side}'s attack fizzles out${swing <= -1 ? ", and a pawn goes too" : ""}`;
    else if (swing <= -2 && bestSwing > swing) {
      if (F.hangsSelf && rF.capture && reply.uci[0].slice(2, 4) === m.uci.slice(2, 4)) wrong = `Oops! Nothing protects ${mark(`the ${PN[m.piece]} on ${m.uci.slice(2, 4)}`, [m.uci.slice(2, 4)])}, so ${reply.san[0]} just takes it`;
      else if (rF.fork) wrong = `This allows ${reply.san[0]}, a fork that hits ${mark("two pieces", rF.fork.map(sqOf))} at once`;
      else if (rF.pin) wrong = `This allows ${reply.san[0]}, which pins ${mark(`the ${rF.pin.pinned.replace(/ on .*/, "")}`, [sqOf(rF.pin.pinned)])}`;
      else wrong = `This loses ${mark(amt(-swing), playedCaps.lost)}`;
    }
    else if (swing <= -1 && bestSwing > swing) wrong = `This gives away ${mark("a pawn", playedCaps.lost)}`;
    else if (rF.fork) wrong = `This allows ${reply.san[0]}, a fork that hits ${mark("two pieces", rF.fork.map(sqOf))} at once`;
    else if (rF.pin) wrong = `This allows ${reply.san[0]}, which pins ${mark(`the ${rF.pin.pinned.replace(/ on .*/, "")}`, [sqOf(rF.pin.pinned)])}`;
    else if (F.kingMove) wrong = "The king wanders out instead of the other pieces getting to work";
    else if (bestSwing - swing >= 2) wrong = `This misses a chance to win ${mark(amt(bestSwing - swing), bestCaps.won)}`;
    else if (F.capture && o.w_before - o.w_after > 10) wrong = `Grabbing this lets ${opp} breathe again`;
    else if (reply) wrong = `This gives ${opp} a free move to play ${reply.san[0]}${rF.attacks ? `, going after ${mark(`the ${rF.attacks.replace(/ on .*/, "")}`, [sqOf(rF.attacks)])}` : ""}`;
    let better = "";
    const bm = mateIn(best.score);
    if (bm && (best.score.mate > 0) === white) better = bm === 1 ? `${best.san[0]} was checkmate right away!` : `${best.san[0]} would have forced checkmate in ${bm}`;
    else if (qTrade) better = `Better was ${best.san[0]}, keeping the queens on and the attack going`;
    else {
      const br = bestWhy(goodReasons(bF));
      if (wrong.startsWith("This misses a chance")) better = `${best.san[0]} was the way to do it`;
      else if (bestSwing >= 2 && bestSwing > swing) better = `Better was ${best.san[0]}, which wins ${mark(amt(bestSwing), bestCaps.won)}`;
      else if (br.length) better = `Better was ${best.san[0]} — it ${br[0]}`;
      else better = `Better was ${best.san[0]}`;
    }
    const r0 = rank(p.score), r1 = rank(next.score);
    const swingS = r0 !== r1 ? `${side} goes from ${feel(r0)} to ${feel(r1)}` : "";
    if (reply && best && wrong.includes(`free move to play ${reply.san[0]}`) && better.startsWith(`Better was ${best.san[0]}`) && best.san[0] === reply.san[0])
      better = better.replace(`Better was ${best.san[0]}`, `${side} should have played ${best.san[0]} first`);
    if (o.cls === "miss") return finish([`So close! ${opp}'s last move left an opening`, better, swingS]);
    return finish([wrong, better, swingS]);
  }


  // why a (best) move works, in plain words: "It forks the knight and the rook…"
  function whyBest(fen, ucis) { return whyBestM(fen, ucis).text; }
  // the same, with its marked phrases ("the knight" → that knight's square)
  function whyBestM(fen, ucis) {
    try {
      MKS = [];
      const c = new Chess(fen), white = c.turn() === "w";
      const F = facts(fen, ucis[0], "middlegame");
      if (F.mate) return { text: "It's checkmate!", marks: [] };
      const r = [];
      const gain = settledBalance(fen, ucis, white) - balance(fen, white);
      if (gain >= 2) r.push(`wins ${mark(amt(gain), lineCaps(fen, ucis, white).won)}`);
      else if (F.capture) r.push(`takes ${mark(`the ${F.capture.split(" on ")[0]}`, [sqOf(F.capture)])}`);
      r.push(...goodReasons(F));
      return r.length ? unmark(`It ${r.slice(0, 2).join(", and ")}.`) : { text: "", marks: [] };
    } catch (e) { return { text: "", marks: [] }; }
  }

  // every reason a move has, as plain text, for the "why is this the best move?" questions
  function reasonsOf(fen, ucis) {
    try {
      MKS = [];
      const c = new Chess(fen), white = c.turn() === "w";
      const F = facts(fen, ucis[0], "middlegame");
      if (F.mate) return ["delivers checkmate"];
      const r = [], gain = settledBalance(fen, ucis, white) - balance(fen, white);
      if (gain >= 2) r.push(`wins ${amt(gain)}`); else if (F.capture) r.push(`takes the ${F.capture.split(" on ")[0]}`);
      r.push(...goodReasons(F));
      return r.map(s => unmark(s).text);
    } catch (e) { return []; }
  }
  // one position with the engine, in the shape buildReport expects
  async function analyzePosition(eng, fen, depth, mpv, movetime) {
    const c = new Chess(fen), wtm = c.turn() === "w";
    if (c.game_over()) return { fen, over: true, score: c.in_checkmate() ? { mate: 0, winner: wtm ? "b" : "w" } : { cp: 0, over: true }, lines: [], legal: 0 };
    const legal = c.moves().length;
    const raw = await eng.analyze(fen, depth, Math.min(mpv, legal), movetime || 0);
    const lines = raw.filter(l => l.uci && l.uci.length).map(l => { const ucis = l.uci.slice(0, 10); return { score: toWhite(l.score, wtm), uci: ucis, san: sanLine(fen, ucis) }; });
    if (!lines.length) lines.push({ score: { cp: 0 }, uci: [], san: [] });
    return { fen, lines, score: lines[0].score, legal };
  }

  // re-run the coach on a saved review (so older reviews get the newest explanations)
  function reexplain(D) {
    try {
      const parseEval = (t, raw) => { if (raw) return raw; if (/^-?M\d+/.test(t)) { const n = +t.replace(/[^\d]/g, ""); return { mate: t.startsWith("-") ? -n : n }; } const v = parseFloat(t); return { cp: isNaN(v) ? 0 : Math.round(v * 100) }; };
      const c = new Chess(D.fens[0]); const moves = [];
      for (const mv of D.moves) { const r = c.move({ from: mv.uci.slice(0, 2), to: mv.uci.slice(2, 4), promotion: mv.uci[4] }); if (!r) return D; moves.push({ san: r.san, uci: mv.uci, captured: r.captured, piece: r.piece }); }
      const P = D.fens.map((f, i) => { const cc = new Chess(f); return { fen: f, score: D.evals[i].raw, legal: cc.game_over() ? 0 : cc.moves().length,
        lines: (D.lines[i] || []).map(l => ({ score: parseEval(l.eval, l.score), uci: l.uci || [], san: l.san || [] })) }; });
      const ctx = { moves, P, out: D.moves, OP: D.openings, phase: D.phase, fens: D.fens };
      D.moves.forEach((o, i) => { try { const u = unmark(explainMove(i, ctx)); o.why = u.text; o.marks = u.marks; } catch (e) { } });
    } catch (e) { }
    return D;
  }

  // ---------- main ----------
  // engines: one engine or an array of engines (each analyzes different positions at the same time).
  // opts: depth, multipv, openings, movetime (ms cap per position), prev (an earlier pass's positions: lets
  // book moves and already-decided positions get a lighter search), onlyNeeded (skip positions prev covers well).
  async function analyzeGame(game, engines, opts, onProgress, shouldStop) {
    const pool = Array.isArray(engines) ? engines : [engines];
    const depth = opts.depth || 18, mpv = opts.multipv || 2, cap = opts.movetime || 0;
    const DB = opts.openings || {}, prev = opts.prev || null;
    const key = f => f.split(" ").slice(0, 3).join(" ");
    const { fens } = game, total = fens.length, P = new Array(total);
    const t0 = Date.now(); let done = 0, next = 0, failed = null;
    const plan = i => { // how hard to look at position i
      if (!prev) return depth;
      const nextFen = fens[i + 1]; if (nextFen && DB[key(nextFen)] && i < 24) return Math.min(depth, 12);   // book move: easy
      const sc = prev[i] && prev[i].score; if (sc && (("mate" in sc && sc.mate !== 0) || Math.abs(sc.cp || 0) >= 900)) return Math.min(depth, 12); // already decided
      return depth;
    };
    async function one(eng, i) {
      const c = new Chess(fens[i]), wtm = c.turn() === "w";
      if (c.game_over()) { P[i] = { fen: fens[i], over: true, score: c.in_checkmate() ? { mate: 0, winner: wtm ? "b" : "w" } : { cp: 0, over: true }, lines: [], legal: 0 }; return; }
      const legal = c.moves().length;
      const raw = await eng.analyze(fens[i], plan(i), Math.min(mpv, legal), cap);
      const lines = raw.filter(l => l.uci && l.uci.length).map(l => { const ucis = l.uci.slice(0, 10); return { score: toWhite(l.score, wtm), uci: ucis, san: sanLine(fens[i], ucis) }; });
      if (!lines.length) lines.push({ score: { cp: 0 }, uci: [], san: [] });
      P[i] = { fen: fens[i], lines, score: lines[0].score, legal };
    }
    async function worker(eng) {
      while (!failed) {
        if (shouldStop && shouldStop()) { failed = new Error("cancelled"); return; }
        const i = next++; if (i >= total) return;
        try { await one(eng, i); } catch (e) { failed = e; return; }
        done++; if (onProgress) onProgress({ i, done, total, P, elapsed: Date.now() - t0 });
      }
    }
    await Promise.all(pool.map(worker));
    if (failed) throw failed;
    return buildReport(game, P, DB, { depth, engineName: pool[0].name || "Stockfish" });
  }

  function buildReport(game, P, DB, meta) {
    const { moves, fens, headers } = game;
    const key = f => f.split(" ").slice(0, 3).join(" ");
    // openings
    const OP = []; let cur = null, inbook = true;
    for (let i = 0; i < moves.length; i++) {
      const k = key(fens[i + 1]), h = DB[k];
      if (h && h[2]) cur = { eco: h[0], name: h[1] };
      else if (h && !cur) cur = { eco: h[0], name: h[1] };
      if (!h) inbook = false;
      OP.push({ opening: cur, book: inbook });
    }
    const W = P.map(p => winPct(p.score));
    const out = [];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i], white = i % 2 === 0 ? isWhiteToMove(fens[0]) : !isWhiteToMove(fens[0]);
      const p = P[i], best = p.lines[0];
      const before = pov(W[i], white), after = pov(W[i + 1], white), loss = Math.max(0, before - after);
      const played = m.uci, isBest = best && played === best.uci[0];
      let cls;
      if (OP[i].book) cls = "book";
      else if (p.legal === 1) cls = "forced";
      else if (isBest) cls = "best";
      else if (loss <= 2) cls = "excellent";
      else if (loss <= 5) cls = "good";
      else if (loss <= 10) cls = "inaccuracy";
      else if (loss <= 20) cls = "mistake";
      else cls = "blunder";
      const recap = i > 0 && played.slice(2, 4) === moves[i - 1].uci.slice(2, 4);
      if (cls === "best" && p.lines.length > 1 && !recap) {
        const second = pov(winPct(p.lines[1].score), white);
        if (before - second >= 20 && after >= 35 && before < 97) cls = "great";
      }
      if (["best", "great", "excellent"].includes(cls) && isSac(p.fen, played) && after >= 50 && before < 98) cls = "brilliant";
      if (i >= 1 && ["mistake", "blunder"].includes(out[i - 1].cls) && ["inaccuracy", "mistake", "blunder"].includes(cls) && before >= 70) cls = "miss";
      const bs = best ? best.score : {}, ps = P[i + 1].score;
      const mateForMe = "mate" in bs && bs.mate !== 0 && ((bs.mate > 0) === white) && Math.abs(bs.mate) <= 3;
      const delivered = "mate" in ps && ps.mate === 0;
      const stillMate = "mate" in ps && ps.mate !== 0 && ((ps.mate > 0) === white);
      if (mateForMe && !isBest && !delivered && !stillMate) cls = "miss";
      const acc = ["book", "forced"].includes(cls) ? 100 : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
      out.push({
        san: m.san, uci: played, cls, loss: +loss.toFixed(2), acc: +acc.toFixed(1), white,
        best_san: best ? best.san[0] : m.san, best_uci: best ? best.uci[0] : played, best_line: best ? best.san : [], best_pv: best ? best.uci : [],
        eval_after: fmt(P[i + 1].score), eval_best: best ? fmt(best.score) : fmt(P[i + 1].score), w_before: +before.toFixed(1), w_after: +after.toFixed(1)
      });
    }
    const agg = a => a.length ? +(((a.reduce((x, y) => x + y, 0) / a.length) + a.length / a.reduce((x, y) => x + 1 / Math.max(y, 1), 0)) / 2).toFixed(1) : null;
    const accFor = white => agg(out.filter(o => o.white === white).map(o => o.acc));
    const cats = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder", "forced"];
    const counts = {}; for (const c of cats) counts[c] = [out.filter(o => o.cls === c && o.white).length, out.filter(o => o.cls === c && !o.white).length];
    // theory departure
    let theory = null;
    const firstOff = OP.findIndex(o => !o.book);
    if (firstOff >= 0 && firstOff < moves.length) {
      const c = new Chess(fens[firstOff]), alts = [];
      for (const mv of c.moves({ verbose: true })) {
        c.move(mv); const h = DB[key(c.fen())]; c.undo();
        if (h) alts.push({ san: mv.san, eco: h[0], name: h[1] });
      }
      if (firstOff > 0 || alts.length) theory = { ply: firstOff, alts: alts.slice(0, 6) };
    }
    // phases
    const mm = fen => (fen.split(" ")[0].match(/[nbrqNBRQ]/g) || []).length;
    const sparse = fen => { const rows = fen.split(" ")[0].split("/"); const cnt = (row, up) => (row.match(up ? /[A-Z]/g : /[a-z]/g) || []).length; return cnt(rows[7], true) < 4 || cnt(rows[0], false) < 4; };
    let mid = null, end = null;
    for (let i = 0; i < moves.length; i++) {
      const f = fens[i + 1];
      if (mid === null && !OP[i].book && (mm(f) <= 10 || sparse(f) || i >= 24)) mid = i;
      if (end === null && mm(f) <= 6) end = i;
    }
    if (end !== null && mid === null) mid = end;
    const phase = moves.map((_, i) => end !== null && i >= end ? "endgame" : mid !== null && i >= mid ? "middlegame" : "opening");
    const phases = {};
    for (const ph of ["opening", "middlegame", "endgame"]) phases[ph] = [true, false].map(w => agg(out.filter((o, i) => o.white === w && phase[i] === ph).map(o => o.acc)));
    const ctx = { moves, P, out, OP, phase, fens };
    out.forEach((o, i) => { try { const u = unmark(explainMove(i, ctx)); o.why = u.text; o.marks = u.marks; } catch (e) { o.why = ""; } });
    const lines = P.map(p => p.lines.map(l => ({ eval: fmt(l.score), score: l.score, san: l.san, uci: l.uci })));
    return {
      v: 2, headers, start: fens[0], fens, pgn: game.pgn, clocks: game.clocks,
      evals: P.map((p, i) => ({ w: +W[i].toFixed(1), txt: fmt(p.score), raw: p.score })),
      moves: out, openings: OP, theory, phase, phases, phase_start: { opening: 0, middlegame: mid, endgame: end }, lines,
      accuracy: [accFor(true), accFor(false)], counts,
      meta: { depth: meta.depth, engine: meta.engineName, analyzedAt: new Date().toISOString() }
    };
  }
  function isWhiteToMove(fen) { return fen.split(" ")[1] === "w"; }

  root.Analyzer = { parseGame, analyzeGame, buildReport, reexplain, whyBest, whyBestM, reasonsOf, analyzePosition, fmt, winPct };
})(typeof globalThis !== "undefined" ? globalThis : this);
