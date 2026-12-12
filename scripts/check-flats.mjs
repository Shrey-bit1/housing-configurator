#!/usr/bin/env node
/**
 * THE BEFORE-AND-AFTER CHECK (run 0050). Opens every flat in the unit library
 * (`public/units/index.json`) in the dev app, one after another, and records
 * `window.__app.summary()` for each: rooms per floor, doors, entrances, rule
 * counts and failed rule ids. Compares that with the baseline in
 * `scripts/check-flats.baseline.json`; any difference is printed and the exit
 * code is 1.
 *
 *   node scripts/check-flats.mjs            compare with the baseline
 *   node scripts/check-flats.mjs --update   write what it saw as the baseline
 *
 * It needs a dev server of this app (`npm run dev` or `npm run dev:vite`) and
 * reuses the one at CHECK_URL (default http://localhost:5173). With none up, it
 * starts Vite in this process and stops it at the end.
 *
 * Each flat goes through `?fresh&project=`, so through `readAndImport`, the
 * same import the Open button uses. A library file is a `dwelling-unit`; its
 * `sourceProject` (what the library's own Open loads) is served to the page
 * at `/__check/<file>` by the browser here, so the app is not changed for it.
 *
 * Browser: Playwright from `../bottom-up-design/node_modules` (set
 * PLAYWRIGHT_FROM to another folder that has it), driving the installed
 * Google Chrome headless, on the GPU (see the launch below).
 */
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE = join(ROOT, "scripts", "check-flats.baseline.json");
const UNITS = join(ROOT, "public", "units");
const URL0 = (process.env.CHECK_URL ?? "http://localhost:5173").replace(/\/$/, "");
const update = process.argv.includes("--update");
const started = Date.now();

const pwDir = resolve(process.env.PLAYWRIGHT_FROM ?? join(ROOT, "..", "bottom-up-design"));
const { chromium } = createRequire(join(pwDir, "package.json"))("playwright");

// ── a server: reuse one, or start Vite here ──────────────────────────────
let vite = null;
const up = await fetch(URL0).then((r) => r.ok, () => false);
if (!up) {
  const { createServer } = await import("vite");
  const port = Number(new URL(URL0).port || 80);
  vite = await createServer({ root: ROOT, logLevel: "error", server: { port, strictPort: true } });
  await vite.listen();
}

// ── every flat ───────────────────────────────────────────────────────────
const index = JSON.parse(readFileSync(join(UNITS, "index.json"), "utf8"));
const files = index.units.map((u) => u.file);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  // The machine's GPU: the summary holds counts, not pixels, and SwiftShader
  // draws this app at 2 frames a second (8 s a flat instead of about 2).
  // CHECK_SOFTWARE_GL=1 uses SwiftShader, as the suite does.
  args: process.env.CHECK_SOFTWARE_GL === "1"
    ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=angle"]
    : [],
});
const context = await browser.newContext({
  viewport: { width: 480, height: 300 }, deviceScaleFactor: 1, locale: "en-GB", timezoneId: "Europe/Zurich",
});
// Nothing leaves the machine (web fonts are answered empty).
await context.route(
  (u) => /^https?:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname),
  (r) => r.fulfill({ status: 200, body: "" }),
);
await context.route((u) => u.pathname.startsWith("/__check/"), (r) => {
  const name = decodeURIComponent(new URL(r.request().url()).pathname.split("/").pop());
  const src = JSON.parse(readFileSync(join(UNITS, name), "utf8")).sourceProject;
  return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(src) });
});

const page = await context.newPage();
page.on("dialog", (d) => d.dismiss()); // a confirm here means something was already loaded: fail, don't replace
let current = "";
const errors = [];
page.on("pageerror", (e) => errors.push(`${current}: ${e}`));
page.on("console", (m) => {
  if (m.type() === "error" && !/favicon\.ico/.test(m.location().url)) errors.push(`${current}: ${m.text()}`);
});

const seen = {};
for (const file of files) {
  current = file;
  await page.goto(`${URL0}/?fresh&project=/__check/${encodeURIComponent(file)}`);
  await page.waitForFunction(() => window.__app?.ready, undefined, { timeout: 120_000, polling: 100 });
  const s = await page.evaluate(() => window.__app.summary());
  delete s.ready;
  seen[file] = s;
}
await browser.close();
if (vite) await vite.close();

// ── compare or write ─────────────────────────────────────────────────────
const secs = ((Date.now() - started) / 1000).toFixed(1);
for (const e of errors) console.log(`console error  ${e}`);
if (update) {
  writeFileSync(BASELINE, JSON.stringify(seen, null, 2) + "\n");
  console.log(`baseline written: ${files.length} flats, ${secs} s -> scripts/check-flats.baseline.json`);
  process.exit(0);
}
if (!existsSync(BASELINE)) {
  console.log("no baseline; run with --update first");
  process.exit(1);
}
const base = JSON.parse(readFileSync(BASELINE, "utf8"));
const differ = [];
for (const name of new Set([...Object.keys(base), ...Object.keys(seen)])) {
  const a = JSON.stringify(base[name] ?? null);
  const b = JSON.stringify(seen[name] ?? null);
  if (a !== b) differ.push(`DIFF ${name}\n  baseline ${a}\n  now      ${b}`);
}
for (const d of differ) console.log(d);
console.log(`${differ.length ? "FAIL" : "PASS"} ${files.length} flats, ${differ.length} differ, ${secs} s`);
process.exit(differ.length ? 1 : 0);
