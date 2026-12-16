import { chromium } from "playwright-core";
const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox","--no-zygote","--single-process","--disable-gpu","--disable-dev-shm-usage","--no-first-run","--disable-dbus"];
const B = "http://127.0.0.1:8138";
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 900, height: 430 }, locale: "fr-FR" });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));

await page.goto(`${B}/index.html`);
await page.evaluate(() => localStorage.removeItem("dilan_unlocked"));
await page.goto(`${B}/ios.html`, { waitUntil: "load" });
await page.waitForTimeout(4000);

const gateShown = await page.evaluate(() => !document.getElementById("gate").classList.contains("hidden"));
await page.screenshot({ path: "/data/data/com.termux/files/usr/tmp/opencode/vis/shots4/ios-gate.png" });

await page.fill("#gateCode", "000000");
await page.click("#gateGo");
await page.waitForTimeout(400);
const errText = await page.textContent("#gateErr");
const stillShown = await page.evaluate(() => !document.getElementById("gate").classList.contains("hidden"));

await page.fill("#gateCode", "5475341387");
await page.click("#gateGo");
await page.waitForTimeout(600);
const gateHidden = await page.evaluate(() => document.getElementById("gate").classList.contains("hidden"));
const unlocked = await page.evaluate(() => localStorage.getItem("dilan_unlocked"));

console.log(JSON.stringify({ gateShown, wrongCodeErr: errText, stillShownAfterWrong: stillShown, gateHiddenAfterRight: gateHidden, unlocked }, null, 1));
console.log("pageerrors=" + JSON.stringify(errs));
await browser.close();
