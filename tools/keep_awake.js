#!/usr/bin/env node
/* Keeps the Streamlit app awake: Community Cloud puts apps to sleep after 12 hours without a visitor, and a plain
   HTTP request doesn't count (it only gets a static page). This opens the app in a real headless browser, clicks
   "Yes, get this app back up!" if it's asleep, and waits until the app itself is running.
   Exit code 0 = the app is up, 1 = couldn't confirm it. */
"use strict";
const { chromium } = require("playwright");
const URL = process.env.APP_URL || "https://chess-reviewer.streamlit.app/";
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
  let state = "awake", up = false;
  try {
    await pg.goto(URL, { waitUntil: "domcontentloaded", timeout: 90000 });
    for (let t = 0; t < 150 && !up; t++) { // up to ~5 minutes: a cold start can take a while
      const btn = pg.getByRole("button", { name: /get this app back up/i });
      if (await btn.count().catch(() => 0)) { state = "was asleep, woke it"; await btn.first().click().catch(() => { }); }
      up = pg.frames().some(f => /chess_review/.test(f.url()));
      if (!up) await pg.waitForTimeout(2000);
    }
    if (up) await pg.waitForTimeout(8000); // stay a moment so it counts as a real visit
  } catch (e) { state = "error: " + e.message; }
  console.log(`[keep-awake] ${new Date().toISOString()} ${URL} ${up ? "UP" : "NOT CONFIRMED"} (${state})`);
  await b.close(); process.exit(up ? 0 : 1);
})();
