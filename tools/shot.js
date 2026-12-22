// Temporary: screenshot the live app as a visitor would see it, to debug a layout report
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  for (const [name, vp, mob] of [["desk", { width: 1690, height: 990 }, false], ["phone", { width: 390, height: 844 }, true]]) {
    const pg = await b.newPage({ viewport: vp, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1 });
    const logs = []; pg.on("console", m => { if (m.type() === "error") logs.push(m.text().slice(0, 200)); }); pg.on("pageerror", e => logs.push("PAGEERROR " + e.message.slice(0, 300)));
    await pg.goto("https://chess-reviewer.streamlit.app/", { waitUntil: "domcontentloaded", timeout: 90000 });
    for (let i = 0; i < 60; i++) { const btn = pg.getByRole("button", { name: /get this app back up/i }); if (await btn.count()) await btn.first().click().catch(() => { }); if (pg.frames().some(f => /chess_review/.test(f.url()))) break; await pg.waitForTimeout(2000); }
    await pg.waitForTimeout(9000);
    await pg.screenshot({ path: `shots/${name}.png` });
    const fr = pg.frames().find(f => /chess_review/.test(f.url()));
    if (fr) { const info = await fr.evaluate(() => { const els = [...document.querySelectorAll("body *")].filter(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return (s.position === "fixed" || s.position === "absolute") && r.width > 150 && r.height > 80 && s.display !== "none" && s.visibility !== "hidden" && !e.hidden && r.right > innerWidth * 0.6 && r.bottom > innerHeight * 0.6; }).map(e => `${e.tagName}#${e.id}.${String(e.className).slice(0, 40)} ${JSON.stringify(e.getBoundingClientRect())}`); return { w: innerWidth, h: innerHeight, scrollH: document.scrollingElement.scrollHeight, els }; }).catch(e => String(e)); console.log(name, JSON.stringify(info)); }
    const outer = await pg.evaluate(() => [...document.querySelectorAll("body *")].filter(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.position === "fixed" && r.width > 100 && r.height > 50 && s.display !== "none"; }).map(e => `${e.tagName}.${String(e.className).slice(0, 50)} ${Math.round(e.getBoundingClientRect().x)},${Math.round(e.getBoundingClientRect().y)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
    console.log(name, "outer fixed:", JSON.stringify(outer)); console.log(name, "errors:", JSON.stringify(logs.slice(0, 8)));
  }
  await b.close();
})();
