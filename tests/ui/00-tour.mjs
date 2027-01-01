export const name = "Tour: home, a review, puzzles, coach, openings, profile, all stats";
export default async function ({ page, shot, ok, size }) {
  await page.waitForSelector("#spRcList .rc-item", { timeout: 15000 });
  const rows = await page.$$eval("#spRcList .rc-item", L => L.map(x => x.textContent)); ok(rows.length === 5, "home lists 5 recent games"); ok(rows.every(t => /Ready/.test(t)), "all of them Ready");
  await shot("home");
  await page.click("#spRcList .rc-item"); await page.waitForFunction(() => document.getElementById("splash").hidden); await page.waitForTimeout(1300); await shot("review");
  const look = await page.$$eval("#bubble .st-list li", L => L.map(x => x.textContent)); ok(look.length > 0 && look.every(t => !/(So close!|Great find\.)\s*$/.test(t)), "moves worth a look each say why: " + look.join(" / "));
  if (size === "phone") ok(await page.evaluate(() => document.querySelector("#next").getBoundingClientRect().bottom <= document.getElementById("tabbar").getBoundingClientRect().top), "move buttons sit clear of the tab bar");
  await page.click("#tabM"); await page.waitForTimeout(200); await page.click("#next"); await page.click("#next"); await page.click("#next"); await page.waitForTimeout(500);
  ok((await page.textContent("#bubble")).length > 30, "a move shows its verdict and reason"); await shot("move");
  const go = async m => { await page.evaluate(m => setMode(m), m); await page.waitForTimeout(1200); };
  await go("puzzles"); ok(await page.isVisible("#pzCard"), "puzzles open"); await shot("puzzles");
  await go("play"); ok(/Practice game/.test(await page.textContent("#playPanel")), "coach opens"); await shot("coach");
  await go("learn"); ok((await page.$$(".ls-card")).length > 5, "openings open"); await shot("openings");
  await go("profile"); ok(/What's working/.test(await page.textContent("#profilePanel")), "profile opens"); await shot("profile", { fullPage: size === "phone" });
  await page.evaluate(() => openProgress()); await page.waitForSelector(".pg-cards"); await page.waitForTimeout(900); ok((await page.$$(".pg-tc")).length >= 4, "stats split by time control");
  const card = () => page.$$eval(".pg-card", L => L.find(x => /Rating/.test(x.textContent)).textContent); ok(!/started at/.test(await card()), "no mixed-up starting rating on All: " + await card());
  ok(await page.evaluate(() => document.querySelector(".pg-line").getAttribute("pathLength") === "2000"), "the accuracy line is drawn to the end"); await page.waitForTimeout(900); await shot("stats");
  await page.click('.pg-tc[data-tc="blitz"]'); await page.waitForTimeout(300); ok(/started at/.test(await card()), "blitz shows its own starting rating: " + await card());
  let big = 0; page.on("request", r => { if (/reviews\/index\.json/.test(r.url())) big++; }); await page.evaluate(() => refreshRecent()); await page.waitForTimeout(1500); ok(big === 0, "refreshing doesn't download the whole index again when nothing changed");
}
