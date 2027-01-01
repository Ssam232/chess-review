export const name = "Tour: home, a review, puzzles, coach, openings, profile, all stats";
export default async function ({ page, shot, ok, size }) {
  await page.waitForSelector("#spRcList .rc-item", { timeout: 15000 });
  const rows = await page.$$eval("#spRcList .rc-item", L => L.map(x => x.textContent)); ok(rows.length === 5, "home lists 5 recent games"); ok(rows.every(t => /Ready/.test(t)), "all of them Ready");
  await shot("home");
  await page.click("#spRcList .rc-item"); await page.waitForFunction(() => document.getElementById("splash").hidden); await page.waitForTimeout(1300); await shot("review");
  await page.click("#tabM"); await page.waitForTimeout(200); await page.click("#next"); await page.click("#next"); await page.click("#next"); await page.waitForTimeout(500);
  ok((await page.textContent("#bubble")).length > 30, "a move shows its verdict and reason"); await shot("move");
  const go = async m => { await page.evaluate(m => setMode(m), m); await page.waitForTimeout(1200); };
  await go("puzzles"); ok(await page.isVisible("#pzCard"), "puzzles open"); await shot("puzzles");
  await go("play"); ok(/Practice game/.test(await page.textContent("#playPanel")), "coach opens"); await shot("coach");
  await go("learn"); ok((await page.$$(".ls-card")).length > 5, "openings open"); await shot("openings");
  await go("profile"); ok(/What's working/.test(await page.textContent("#profilePanel")), "profile opens"); await shot("profile", { fullPage: size === "phone" });
  await page.evaluate(() => openProgress()); await page.waitForSelector(".pg-cards"); await page.waitForTimeout(900); ok((await page.$$(".pg-tc")).length >= 4, "stats split by time control"); await shot("stats");
}
