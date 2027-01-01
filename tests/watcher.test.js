// The watcher asks for this month's list every minute, and for last month's too on the 1st.
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "..", "tools/analyze_games.js"), "utf8"), fn = src.match(/function monthLists[\s\S]*?\n}\n/)[0], monthLists = new Function(fn + "return monthLists")();
test("which month lists are asked", () => {
  assert.deepEqual(monthLists(new Date("2027-01-01T00:05:00Z")), ["2027/01", "2026/12"]); assert.deepEqual(monthLists(new Date("2027-01-31T23:59:00Z")), ["2027/01"]);
  assert.deepEqual(monthLists(new Date("2027-03-01T05:00:00Z")), ["2027/03", "2027/02"]); assert.deepEqual(monthLists(new Date("2027-12-15T05:00:00Z")), ["2027/12"]);
});
