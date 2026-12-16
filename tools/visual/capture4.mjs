import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox", "--no-zygote", "--single-process", "--disable-gpu",
  "--disable-dev-shm-usage", "--no-first-run", "--disable-dbus"];
const BASE = "http://127.0.0.1:8138";
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots4";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 900, height: 430 }, locale: "fr-FR" });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
page.on("console", (m) => { if (m.type() === "error") errs.push("CONSOLE " + m.text().slice(0, 200)); });

for (const theme of ["dark", "light"]) {
  await page.goto(`${BASE}/index.html`);
  await page.evaluate((t) => localStorage.setItem("dilan_theme", t), theme);
  await page.evaluate(() => localStorage.removeItem("install_dismissed"));
  await page.goto(`${BASE}/ios.html`, { waitUntil: "load" });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${OUT}/ios-${theme}-home.png` });

  // enter live browse
  await page.click('[data-mode="live"]');
  await page.waitForTimeout(4000);
  const catCount = await page.$$eval("#cats .chip", (e) => e.length).catch(() => -1);
  const rowCount = await page.$$eval("#list .row", (e) => e.length).catch(() => -1);
  const status = await page.textContent("#status").catch(() => "");
  console.log(theme, "cats=", catCount, "rows=", rowCount, "status=", JSON.stringify(status));
  await page.screenshot({ path: `${OUT}/ios-${theme}-browse.png` });

  // open a channel (player)
  if (rowCount > 0) {
    await page.click("#list .row");
    await page.waitForTimeout(6000);
    const pstat = await page.textContent("#pstat").catch(() => "");
    console.log(theme, "player stat=", JSON.stringify(pstat));
    await page.screenshot({ path: `${OUT}/ios-${theme}-player.png` });
    await page.click("#closePlayer").catch(() => {});
    await page.waitForTimeout(500);
  }
}

console.log("ERRORS=" + JSON.stringify(errs.slice(0, 12), null, 1));
await browser.close();
