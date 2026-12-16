import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox", "--no-zygote", "--single-process", "--disable-gpu",
  "--disable-dev-shm-usage", "--no-first-run", "--disable-dbus"];
const BASE = process.env.BASE || "http://127.0.0.1:8137";
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots2";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
const page = await ctx.newPage();

async function env(theme, lang = "fr") {
  await page.evaluate(([t, l]) => {
    try { localStorage.setItem("dilan_theme", t); localStorage.setItem("dilan_lang", l); } catch (e) {}
  }, [theme, lang]);
}
async function go(build, path, w, h, full) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${BASE}/${build}/${path}`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("in")));
  await page.waitForTimeout(300);
}

await page.goto(`${BASE}/after/index.html`, { waitUntil: "load" });

const jobs = [
  { name: "sports", path: "sports.html", theme: "dark", w: 1440, h: 900 },
  { name: "sports", path: "sports.html", theme: "light", w: 1440, h: 900 },
  { name: "privacy", path: "privacy.html", theme: "light", w: 1000, h: 760, full: true },
  { name: "privacy", path: "privacy.html", theme: "dark", w: 1000, h: 760, full: true },
  { name: "index", path: "index.html", theme: "light", w: 1440, h: 900 },
];

for (const build of ["before", "after"]) {
  for (const j of jobs) {
    await env(j.theme);
    await go(build, j.path, j.w, j.h);
    const file = `${OUT}/${build}-${j.name}-${j.theme}.png`;
    await page.screenshot({ path: file, fullPage: !!j.full });
    console.log("shot", build, j.name, j.theme);
  }
}

// computed palette probe (brand tokens on sports, dark & light)
await env("dark");
await go("after", "sports.html", 1440, 900);
const sportsDark = await page.evaluate(() => {
  const cs = getComputedStyle(document.documentElement);
  return { bg: cs.getPropertyValue("--bg").trim(), a1: cs.getPropertyValue("--a1").trim(), a2: cs.getPropertyValue("--a2").trim(), a3: cs.getPropertyValue("--a3").trim() };
});
await env("light");
await go("after", "sports.html", 1440, 900);
const sportsLight = await page.evaluate(() => {
  const cs = getComputedStyle(document.documentElement);
  return { bg: cs.getPropertyValue("--bg").trim(), a1: cs.getPropertyValue("--a1").trim() };
});
console.log("SPORTS=" + JSON.stringify({ sportsDark, sportsLight }));
await browser.close();
console.log("done -> " + OUT);
