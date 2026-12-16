import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox","--no-zygote","--single-process","--disable-gpu","--disable-dev-shm-usage","--no-first-run","--disable-dbus"];
const B = "http://127.0.0.1:8140";
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots8";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 }, locale: "fr-FR" });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));

await page.goto(`${B}/`, { waitUntil: "load" });
await page.waitForTimeout(3000);
const urlStays = page.url();
const isLanding = !!(await page.$("header.site").catch(() => null));
const isApp = !!(await page.$("#drop").catch(() => null));
const h1 = (await page.textContent("h1").catch(() => "")).slice(0, 45);
const iosLinks = await page.$$eval('a[href="ios.html"]', (a) => a.length).catch(() => -1);
await page.screenshot({ path: `${OUT}/apex-landing.png` });

// click the iOS link -> must open the app
await page.click('a[href="ios.html"]').catch(() => {});
await page.waitForTimeout(4000);
const urlAfterLink = page.url();
const appOpened = !!(await page.$("#drop").catch(() => null));
await page.screenshot({ path: `${OUT}/apex-to-app.png` });

console.log(JSON.stringify({ urlStays, isLanding, isApp, h1, iosLinks, urlAfterLink, appOpened, pageerrors: errs }, null, 1));
await browser.close();
