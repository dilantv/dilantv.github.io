import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox","--no-zygote","--single-process","--disable-gpu","--disable-dev-shm-usage","--no-first-run","--disable-dbus"];
const B = "http://127.0.0.1:8139";
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots6";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 900, height: 430 }, locale: "fr-FR" });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));

// 1) root must redirect into the app
await page.goto(`${B}/`, { waitUntil: "load" });
await page.waitForTimeout(3500);
const urlAfter = page.url();
const isApp = await page.$("#drop").then((e) => !!e).catch(() => false);
await page.screenshot({ path: `${OUT}/root-redirect.png` });

// 2) landing page must still render the marketing page
await page.goto(`${B}/landing.html`, { waitUntil: "load" });
await page.waitForTimeout(2500);
const landingH1 = (await page.textContent("h1").catch(() => "")).slice(0, 60);
const landingCanonical = await page.getAttribute('link[rel="canonical"]', "href").catch(() => null);
await page.screenshot({ path: `${OUT}/landing.png` });

// 3) query/hash must be forwarded
await page.goto(`${B}/?go=live`, { waitUntil: "load" });
await page.waitForTimeout(3000);
const urlDeep = page.url();

// 4) drafted pages: store/privacy link targets exist
const storeHtml = await page.goto(`${B}/store.html`, { waitUntil: "load" }).then(() => page.content());
const storeLinks = [...storeHtml.matchAll(/href="(landing\.html[^"]*)"/g)].map((m) => m[1]);
const privacyHtml = await page.goto(`${B}/privacy.html`, { waitUntil: "load" }).then(() => page.content());
const privacyToLanding = /href="landing\.html"/.test(privacyHtml);

console.log(JSON.stringify({
  rootLandsOn: urlAfter, rootIsApp: isApp,
  landingH1, landingCanonical,
  deepLink: urlDeep,
  storeLinks, privacyToLanding,
  pageerrors: errs,
}, null, 1));
await browser.close();
