import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox","--no-zygote","--single-process","--disable-gpu","--disable-dev-shm-usage","--no-first-run","--disable-dbus"];
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots7";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 900, height: 430 }, locale: "fr-FR" });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));

await page.goto("https://dilantv.github.io/", { waitUntil: "load" });
await page.waitForTimeout(4000);
const urlAfter = page.url();
const isApp = !!(await page.$("#drop").catch(() => null));
await page.screenshot({ path: `${OUT}/live-root-app.png` });

await page.goto("https://dilantv.github.io/landing.html", { waitUntil: "load" });
await page.waitForTimeout(2500);
const h1 = (await page.textContent("h1").catch(() => "")).slice(0, 50);
await page.screenshot({ path: `${OUT}/live-landing.png` });

console.log(JSON.stringify({ urlAfter, isApp, landingH1: h1, pageerrors: errs }, null, 1));
await browser.close();
