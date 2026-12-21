// One-off probe: where does Streamlit serve the app's static review files, and how fresh are they? (not part of the app)
const base = "https://chess-reviewer.streamlit.app";
const paths = ["/~/+/component/__main__.chess_review/reviews/index.json", "/component/__main__.chess_review/reviews/index.json",
  "/~/+/component/app.chess_review/reviews/index.json", "/component/app.chess_review/reviews/index.json",
  "/~/+/component/chess_review/reviews/index.json", "/~/+/app/static/reviews/index.json"];
(async () => {
  let hit = null;
  for (const p of paths) { try { const r = await fetch(base + p + "?t=" + Date.now()); const t = await r.text(); const ok = r.ok && t.startsWith("{");
    console.log(`${r.status} ${ok ? "JSON" : "-"} ${t.length}B ${p}`); if (ok && !hit) hit = p; } catch (e) { console.log("ERR " + p + " " + e.message); } }
  if (!hit) return;
  const want = process.env.WANT; const t0 = Date.now();
  for (let i = 0; i < 40; i++) { const r = await fetch(base + hit + "?t=" + Date.now()); const j = await r.json().catch(() => null);
    const n = j && j.games ? j.games.length : -1, has = j && JSON.stringify(j).includes(want);
    console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] games=${n} marker=${has}`); if (has) break; await new Promise(r => setTimeout(r, 5000)); }
})();
