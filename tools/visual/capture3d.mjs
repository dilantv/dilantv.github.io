import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const EXE = "/data/data/com.termux/files/usr/bin/chromium-browser";
const ARGS = ["--no-sandbox", "--no-zygote", "--single-process", "--disable-gpu",
  "--disable-dev-shm-usage", "--no-first-run", "--disable-dbus"];
const OUT = "/data/data/com.termux/files/usr/tmp/opencode/vis/shots3";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, locale: "fr-FR" });
const page = await ctx.newPage();

for (const build of ["before", "after"]) {
  for (const theme of ["dark", "light"]) {
    await page.goto("http://127.0.0.1:8137/after/index.html");
    await page.evaluate((t) => localStorage.setItem("dilan_theme", t), theme);
    await page.goto(`http://127.0.0.1:8137/${build}/ios.html`, { waitUntil: "load" });
    await page.waitForTimeout(2500);
    const probe = await page.evaluate(() => ({
      dataTheme: document.documentElement.getAttribute("data-theme"),
      htmlBg: getComputedStyle(document.documentElement).backgroundColor,
      // sample a card surface
      cardBg: (document.querySelector(".card") ? getComputedStyle(document.querySelector(".card")).backgroundImage.slice(0, 60) : null),
      bodyClass: document.body.className || "(none)",
    }));
    console.log(build, theme, JSON.stringify(probe));
    await page.screenshot({ path: `${OUT}/${build}-ios-landscape-${theme}.png` });
  }
}
await browser.close();
