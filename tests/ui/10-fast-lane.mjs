// A game that only chess.com's untouched list knows about shows up when the app opens, once, and can be reviewed.
export const name = "Fast lane: a just-finished game appears on opening, without using the list up twice";
const end = new Date(Date.now() - 60e3), day = end.toISOString().slice(0, 10).replace(/-/g, "."), time = end.toISOString().slice(11, 19);
const PGN = `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "${day}"]\n[White "Ssam232"]\n[Black "FastLaneFred"]\n[Result "1-0"]\n[WhiteElo "437"]\n[BlackElo "420"]\n[TimeControl "600"]\n[EndDate "${day}"]\n[EndTime "${time}"]\n[Link "https://www.chess.com/game/live/aaaa-bbbb"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0\n`;
const asked = []; let json = [];
export const chesscom = r => { const u = r.request().url(); asked.push(u); const h = { "access-control-allow-origin": "*" };
  return u.endsWith("/pgn") ? r.fulfill({ status: 200, contentType: "text/plain", headers: h, body: PGN }) : r.fulfill({ status: 200, contentType: "application/json", headers: h, body: JSON.stringify({ games: json }) }); };
export default async function ({ page, shot, ok }) {
  await page.waitForFunction(() => /FastLaneFred/.test(document.getElementById("spRcList").textContent), null, { timeout: 15000 });
  const rows = () => page.$$eval("#spRcList .rc-item", L => L.map(x => x.textContent));
  ok(/FastLaneFred.*Analyze/.test((await rows())[0]), "the new game is on top: " + (await rows())[0]); await shot("found");
  const pgnAsks = () => page.evaluate(() => JSON.parse(localStorage.getItem("gr-fresh")).at), a = await pgnAsks();
  await page.evaluate(() => refreshRecent()); await page.waitForTimeout(600); ok(JSON.stringify(await pgnAsks()) === JSON.stringify(a), "coming straight back doesn't spend another look");
  await page.click("#spRefresh"); await page.waitForTimeout(900); const b = await pgnAsks(); ok(Object.keys(b).length === 2 && b[Object.keys(a)[0]] === Object.values(a)[0], "Refresh uses the second list: " + Object.keys(b).join(", "));
  ok((await page.textContent("#toast")).includes("hasn't listed anything newer"), "and says what to do when there's nothing newer"); await shot("nothing-newer");
  await page.evaluate(e => { LIVE = [{ id: "123", url: "https://www.chess.com/game/live/123", white: "Ssam232", black: "FastLaneFred", whiteElo: 437, blackElo: 420, heroColor: "w", result: "win", timeClass: "rapid", end: e, pgn: "x" }]; renderRecent(); }, Math.floor(end / 1000));
  ok((await rows()).filter(t => /FastLaneFred/.test(t)).length === 1, "the same game under another ID still shows once");
  const real = await page.evaluate(() => { const g = serverGames()[0]; return !!srvFind({ id: "other", url: "https://x/other", white: g.white, black: g.black, end: g.end }); }); ok(real, "a ready review is found by players and end time");
  await page.evaluate(() => { LIVE = null; renderRecent(); }); await page.click("#spRcList .rc-item"); await page.waitForFunction(() => D && D.headers && D.headers.Black === "FastLaneFred", null, { timeout: 60000 }); ok(true, "tapping it opens its review"); await page.waitForTimeout(900); await shot("review");
}
