import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox", "--no-zygote", "--single-process", "--disable-gpu",
  "--disable-dev-shm-usage", "--no-first-run", "--disable-dbus"];
const BASE = process.env.BASE || "http://127.0.0.1:8137";
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots3";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
const page = await ctx.newPage();

async function env(theme) {
  await page.evaluate((t) => { try { localStorage.setItem("dilan_theme", t); } catch (e) {} }, theme);
}
async function go(build, path, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${BASE}/${build}/${path}`, { waitUntil: "load" });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("in")));
  await page.waitForTimeout(200);
}

await page.goto(`${BASE}/after/index.html`, { waitUntil: "load" });

const jobs = [
  { name: "watch", path: "watch.html", w: 1440, h: 900 },
  { name: "reseller", path: "reseller.html", w: 1000, h: 700 },
  { name: "ios", path: "ios.html", w: 390, h: 844 },
];

for (const build of ["before", "after"]) {
  for (const j of jobs) {
    for (const theme of ["dark", "light"]) {
      await env(theme);
      await go(build, j.path, j.w, j.h);
      await page.screenshot({ path: `${OUT}/${build}-${j.name}-${theme}.png` });
      console.log("shot", build, j.name, theme);
    }
  }
}

// probe the effective background per theme on each page (after)
const probes = {};
for (const j of jobs) {
  probes[j.name] = {};
  for (const theme of ["dark", "light"]) {
    await env(theme);
    await go("after", j.path, j.w, j.h);
    probes[j.name][theme] = await page.evaluate(() => {
      const b = getComputedStyle(document.body).backgroundColor;
      const h = document.documentElement.getAttribute("data-theme");
      return { dataTheme: h, bodyBg: b };
    });
  }
}
console.log("PROBES=" + JSON.stringify(probes));
await browser.close();
console.log("done -> " + OUT);
