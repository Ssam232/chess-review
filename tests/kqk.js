// An exact solver for king and queen against a lone king, used only by the tests to check the drill and the engine.
// Works backwards from every checkmate. The side with the queen is called "strong". plies(k, q, e, strongToMove) gives
// the number of plies to mate with best play from both sides, or -1 when it can't be forced. Squares are 0..63 (a1 = 0).
"use strict";
const file = s => s & 7, rank = s => s >> 3, near = (a, b) => Math.max(Math.abs(file(a) - file(b)), Math.abs(rank(a) - rank(b))) <= 1;
const KM = Array.from({ length: 64 }, (_, s) => Array.from({ length: 64 }, (_, t) => t).filter(t => t !== s && near(s, t)));
const RAYS = Array.from({ length: 64 }, (_, s) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([dx, dy]) => { const r = []; let x = file(s) + dx, y = rank(s) + dy; while (x >= 0 && x < 8 && y >= 0 && y < 8) { r.push(y * 8 + x); x += dx; y += dy; } return r; }));
const qMoves = (q, k, e) => { const out = []; for (const r of RAYS[q]) for (const t of r) { if (t === k) break; if (t === e) { out.push(t); break; } out.push(t); } return out; };
const hits = (q, k, t) => { for (const r of RAYS[q]) for (const s of r) { if (s === t) return true; if (s === k) break; } return false; }; // does the queen attack t (the lone king never blocks)
const id = (k, q, e, s) => ((k * 64 + q) * 64 + e) * 2 + (s ? 1 : 0);
let T = null;
const weakMoves = (k, q, e) => KM[e].filter(t => !near(t, k) && !(t !== q && hitsThrough(q, k, e, t)));
// the queen sees through the square the king leaves, so test the new square with the old one empty (it already is: rays only stop at k)
const hitsThrough = (q, k, e, t) => hits(q, k, t);
function solve() {
  if (T) return T; T = new Int8Array(64 * 64 * 64 * 2).fill(-1);
  const legalStrong = (k, q, e) => k !== q && k !== e && q !== e && !near(k, e) && !hits(q, k, e), legalWeak = (k, q, e) => k !== q && k !== e && q !== e && !near(k, e);
  const left = new Int8Array(64 * 64 * 64), draw = new Uint8Array(64 * 64 * 64); let cur = [];
  for (let k = 0; k < 64; k++) for (let q = 0; q < 64; q++) for (let e = 0; e < 64; e++) { if (!legalWeak(k, q, e)) continue; const m = weakMoves(k, q, e), i = (k * 64 + q) * 64 + e; left[i] = m.length; if (m.includes(q)) draw[i] = 1; if (!m.length && hits(q, k, e)) { T[id(k, q, e, 0)] = 0; cur.push([k, q, e]); } }
  for (let n = 1; cur.length; n++) {
    const next = [];
    if (n % 2) { for (const [k, q, e] of cur) { // strong side to move could have come from here
      for (const k0 of KM[k]) if (k0 !== q && legalStrong(k0, q, e) && T[id(k0, q, e, 1)] < 0) { T[id(k0, q, e, 1)] = n; next.push([k0, q, e]); }
      for (const q0 of qMoves(q, k, e)) if (q0 !== e && legalStrong(k, q0, e) && T[id(k, q0, e, 1)] < 0) { T[id(k, q0, e, 1)] = n; next.push([k, q0, e]); } } }
    else for (const [k, q, e] of cur) for (const e0 of KM[e]) { // the lone king to move: lost once every move is lost
      if (!legalWeak(k, q, e0)) continue; const i = (k * 64 + q) * 64 + e0; if (T[i * 2] >= 0 || draw[i]) continue; if (--left[i] === 0) { T[i * 2] = n; next.push([k, q, e0]); } }
    cur = next;
  }
  return T;
}
const sq = s => "abcdefgh".indexOf(s[0]) + 8 * (+s[1] - 1), name = s => "abcdefgh"[file(s)] + (rank(s) + 1);
function read(fen) { // → { k, q, e, strong: "w"|"b", toMove }
  const [b, t] = fen.split(" "); const P = {}; b.split("/").forEach((r, ri) => { let f = 0; for (const c of r) { if (/\d/.test(c)) f += +c; else { P[c] = (7 - ri) * 8 + f; f++; } } });
  const strong = "Q" in P ? "w" : "b"; return strong === "w" ? { k: P.K, q: P.Q, e: P.k, strong, strongToMove: t === "w" } : { k: P.k, q: P.q, e: P.K, strong, strongToMove: t === "b" };
}
const plies = fen => { const p = read(fen); return solve()[id(p.k, p.q, p.e, p.strongToMove)]; };
module.exports = { solve, plies, read, id, sq, name, weakMoves, qMoves, KM, near, hits };
