#!/usr/bin/env node
/* Opens the real page in a headless browser and walks through it the way a player would, on a phone and on a desktop.
   Run by .github/workflows/check.yml on every pull request. Each file in tests/ui/*.mjs exports
     export const name = "...";  export default async function ({ page, shot, ok, size }) { ... }
   ok(condition, label) records a check; shot(label) saves a screenshot to the output folder.
   Any page error fails the run. chess.com is never contacted: its public API is answered from saved reviews. */
import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url)), FRONT = path.join(HERE, "..", "frontend"), OUT = process.env.OUT || path.join(HERE, "out");
const JPG = process.env.JPG === "1"; // smaller pictures
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = http.createServer((q, r) => {
  const p = path.join(FRONT, decodeURIComponent(new URL(q.url, "http://x").pathname)), f = p.endsWith(path.sep) ? p + "index.html" : p;
  if (!f.startsWith(FRONT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const { chromium } = require("playwright");
const SIZES = { phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }, desktop: { viewport: { width: 1440, height: 900 } } };
const files = fs.readdirSync(path.join(HERE, "ui")).filter(f => f.endsWith(".mjs") && (!ONLY || ONLY.test(f))).sort();
let bad = 0, n = 0;
const browser = await chromium.launch();
await Promise.all(Object.entries(SIZES).flatMap(([size, opts]) => files.map(async file => {
  const mod = await import(pathToFileURL(path.join(HERE, "ui", file)).href), tag = `${file.replace(".mjs", "")}-${size}`, lines = [], errs = [];
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.on("pageerror", e => errs.push(String(e))); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push("console: " + m.text()); });
  await ctx.route("https://api.chess.com/**", r => mod.chesscom ? mod.chesscom(r) : r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"games":[]}' }));
  const ok = (c, label) => { n++; if (!c) bad++; lines.push(`  ${c ? "ok  " : "FAIL"} ${label}`); return !!c; };
  let k = 0; const shot = async (label, o) => { const f = `${tag}-${String(++k).padStart(2, "0")}-${label.replace(/[^\w]+/g, "-")}.${JPG ? "jpg" : "png"}`; await page.screenshot({ path: path.join(OUT, f), ...(JPG ? { type: "jpeg", quality: 62 } : {}), ...o }); };
  try { await page.goto(BASE, { waitUntil: "load" }); await page.waitForFunction(() => window.serverGames && serverGames().length > 0, null, { timeout: 20000 }); await mod.default({ page, shot, ok, size, ctx, BASE }); }
  catch (e) { ok(false, "ran to the end: " + String(e.message || e).split("\n").slice(0, 4).join(" | ")); await shot("crash").catch(() => { }); }
  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
  console.log(`${mod.name || file} [${size}]\n${lines.join("\n")}`); await ctx.close();
})));
await browser.close(); server.close();
console.log(`\n${n - bad}/${n} checks passed`); process.exit(bad ? 1 : 0);
