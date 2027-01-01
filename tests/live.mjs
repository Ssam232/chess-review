#!/usr/bin/env node
/* Photographs the live Streamlit app at phone and desktop size, and times how long it takes to show the home screen. */
import { createRequire } from "node:module"; import path from "node:path"; import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright"), URL = process.env.APP_URL || "https://chess-reviewer.streamlit.app/", OUT = process.env.OUT || "out"; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); let bad = 0;
for (const [size, o] of Object.entries({ phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, desktop: { viewport: { width: 1440, height: 900 } } })) {
  const pg = await (await b.newContext(o)).newPage(), errs = []; pg.on("pageerror", e => errs.push(String(e))); const t0 = Date.now(); let f = null;
  await pg.goto(URL, { waitUntil: "domcontentloaded" }).catch(() => { });
  for (let k = 0; k < 120 && !f; k++) { const w = pg.getByRole("button", { name: /get this app back up/i }); if (await w.count().catch(() => 0)) await w.first().click().catch(() => { }); f = pg.frames().find(x => /chess_review/.test(x.url())); if (!f) await pg.waitForTimeout(500); }
  if (!f) { console.log(size, "the app never appeared"); bad++; continue; }
  await f.waitForSelector("#spRcList .rc-item", { timeout: 60000 }).catch(() => bad++); console.log(size, "home ready after", ((Date.now() - t0) / 1000).toFixed(1), "s");
  await pg.waitForTimeout(1500); await pg.screenshot({ path: path.join(OUT, `live-${size}-home.png`) });
  const rows = await f.$$eval("#spRcList .rc-item", L => L.map(x => x.innerText.replace(/\s+/g, " "))); console.log(rows.join("\n"));
  for (const m of ["review", "puzzles", "profile"]) { if (m === "review") await f.click("#spRcList .rc-item"); else await f.evaluate(x => setMode(x), m); await pg.waitForTimeout(2500); await pg.screenshot({ path: path.join(OUT, `live-${size}-${m}.png`) }); }
  console.log(size, errs.length ? "page errors: " + errs.join(" | ") : "no page errors"); if (errs.length) bad++;
}
await b.close(); process.exit(bad ? 1 : 0);
