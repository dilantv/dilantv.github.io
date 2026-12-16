import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox","--no-zygote","--single-process","--disable-gpu","--disable-dev-shm-usage","--no-first-run","--disable-dbus"];
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots9";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 }, locale: "fr-FR" });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));

await page.goto("https://dilantv.github.io/", { waitUntil: "load" });
await page.waitForTimeout(3000);
const urlAfter = page.url();
const isLanding = !!(await page.$("header.site").catch(() => null));
const isApp = !!(await page.$("#drop").catch(() => null));
const h1 = (await page.textContent("h1").catch(() => "")).slice(0, 45);
await page.screenshot({ path: `${OUT}/live-apex.png` });

await page.click('a[href="ios.html"]').catch(() => {});
await page.waitForTimeout(4500);
const urlApp = page.url();
const appOpened = !!(await page.$("#drop").catch(() => null));
await page.screenshot({ path: `${OUT}/live-app.png` });

console.log(JSON.stringify({ urlAfter, isLanding, isApp, h1, urlApp, appOpened, pageerrors: errs }, null, 1));
await browser.close();
