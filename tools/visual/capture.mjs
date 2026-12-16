import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = [
  "--no-sandbox", "--no-zygote", "--single-process", "--disable-gpu",
  "--disable-dev-shm-usage", "--no-first-run", "--disable-dbus",
];
const BASE = process.env.BASE || "http://127.0.0.1:8137";
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
console.log("chromium:", browser.version());

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR", deviceScaleFactor: 1 });
const page = await ctx.newPage();

async function env(theme, lang = "fr") {
  await page.evaluate(([t, l]) => {
    try { localStorage.setItem("dilan_theme", t); localStorage.setItem("dilan_lang", l); } catch (e) {}
  }, [theme, lang]);
}
async function go(build, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto(`${BASE}/${build}/index.html`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("in")));
  await page.waitForTimeout(250);
}

// establish origin so localStorage persists across builds (same 127.0.0.1 host)
await page.goto(`${BASE}/after/index.html`, { waitUntil: "load" });

for (const build of ["before", "after"]) {
  for (const theme of ["dark", "light"]) {
    await env(theme);
    await go(build);
    await page.screenshot({ path: `${OUT}/${build}-hero-${theme}.png` });
    console.log(`shot hero ${build} ${theme}`);
    const guides = await page.$("#guides");
    if (guides) await guides.screenshot({ path: `${OUT}/${build}-guides-${theme}.png` });
    const xtream = await page.$("#guides .grid-2 .g-card:nth-child(4)");
    if (xtream) await xtream.screenshot({ path: `${OUT}/${build}-xtream-${theme}.png` });
    console.log(`shot guides/xtream ${build} ${theme}`);
  }
  await env("dark");
  await go(build, 390, 844);
  await page.screenshot({ path: `${OUT}/${build}-mobile-dark.png` });
  console.log(`shot mobile ${build}`);
}

/* ---- functional / a11y report (after build, light) --------------------- */
await env("light");
await go("after");

const tabs = await page.$$eval("[data-tab]", (els) =>
  els.map((e) => ({ id: e.id, selected: e.getAttribute("aria-selected"), tabindex: e.getAttribute("tabindex"), controls: e.getAttribute("aria-controls") }))
);
const panels = await page.$$eval("[data-panel]", (els) =>
  els.map((e) => ({ id: e.id, role: e.getAttribute("role"), labelledby: e.getAttribute("aria-labelledby") }))
);
const xtreamTitle = await page.textContent("#guides .grid-2 .g-card:nth-child(4) h3 span");
const codeColor = await page.$eval(".code-big", (e) => getComputedStyle(e).color);
const xtreamColorBefore = null;

await page.click("#tab-live");
await page.keyboard.press("ArrowRight");
const arrow = {
  movies_selected: await page.$eval("#tab-movies", (e) => e.getAttribute("aria-selected")),
  live_selected: await page.$eval("#tab-live", (e) => e.getAttribute("aria-selected")),
  live_tabindex: await page.$eval("#tab-live", (e) => e.getAttribute("tabindex")),
};

/* same read on the BEFORE build, to show the regression */
await go("before");
const xtreamTitleBefore = await page.textContent("#guides .grid-2 .g-card:nth-child(4) h3 span");
const codeColorBefore = await page.$eval(".code-big", (e) => getComputedStyle(e).color);

console.log("REPORT=" + JSON.stringify({ tabs, panels, xtreamTitle, xtreamTitleBefore, codeColor, codeColorBefore, arrow }, null, 2));
await browser.close();
console.log("done -> " + OUT);
