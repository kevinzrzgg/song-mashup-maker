import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const root = "dist";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  let path = url.pathname;
  if (path.endsWith("/")) path += "index.html";
  const file = join(root, decodeURIComponent(path));
  try {
    const body = readFileSync(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("missing");
  }
});
await new Promise((r) => server.listen(4179, "127.0.0.1", r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://127.0.0.1:4179/", { waitUntil: "domcontentloaded" });
page.on("console", (m) => console.log("PAGE", m.type(), m.text().slice(0, 200)));
await page.evaluate(() => {
  const orig = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = function (data) {
    console.log("decode start", data.byteLength);
    const t = performance.now();
    return orig.call(this, data).then((b) => {
      console.log("decode done", b.duration, "in", Math.round(performance.now() - t));
      return b;
    });
  };
});
await page.setInputFiles('[data-tool-input="f1"]', ".cache/fixtures/carefree.mp3");
const t0 = Date.now();
await page.waitForFunction(() => {
  const well = document.querySelector('[data-tool-input="f1"]')?.closest("label, .well, .file-well");
  const text = document.body.innerText;
  return /Carefree|ready|min/.test(text) && document.querySelector("#go")?.getAttribute("aria-disabled") === "true";
}, null, { timeout: 90000 }).catch(() => null);
console.log("after f1", ((Date.now() - t0) / 1000).toFixed(1), "s");
console.log((await page.locator("body").innerText()).replace(/\\s+/g, " ").slice(0, 500));
await page.setInputFiles('[data-tool-input="f2"]', ".cache/fixtures/wallpaper.mp3");
console.log("ready in", ((Date.now() - t0) / 1000).toFixed(1), "s");
await page.locator('[data-tool-input="level"]').fill("80");
const speed = page.locator('[data-tool-input="speed"]');
console.log("speed before", await speed.inputValue());
await speed.fill("1");
console.log("speed after fill", await speed.inputValue());
await speed.evaluate((el) => { el.value = "1"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
console.log("speed after evaluate", await speed.inputValue());
await page.locator('[data-tool-input="pitch"]').fill("0");
console.log("speed after pitch", await speed.inputValue());
await page.click("#go");
await page.waitForSelector('[data-tool-output][data-state="ready"]', { timeout: 180000 });
const out = await page.locator("[data-tool-output]").innerText();
console.log("OUT", out.replace(/\s+/g, " ").slice(0, 400));
const dur = await page.locator("audio").evaluate((a) => a.duration);
console.log("audio duration", dur);
const play = page.locator("[data-tool-output] button").first();
console.log("play label", await play.innerText());
await play.click();
await page.waitForTimeout(800);
const playing = await page.locator("audio").evaluate((a) => ({ paused: a.paused, t: a.currentTime }));
console.log("playing", playing);
await play.click();
await page.waitForTimeout(300);
const paused = await page.locator("audio").evaluate((a) => a.paused);
console.log("paused after second press", paused, "label", await play.innerText());
// change level after play and re-hear
const level = page.locator('[data-tool-input="level"]');
await level.fill("60");
await page.click("#go");
await page.waitForSelector('[data-tool-output][data-state="ready"]', { timeout: 180000 });
const out2 = await page.locator("[data-tool-output]").innerText();
console.log("AFTER LEVEL", /Level 60/.test(out2), out2.replace(/\s+/g, " ").slice(0, 240));
console.log("seconds total", ((Date.now() - t0) / 1000).toFixed(1));
console.log("errors", errors.slice(0, 5));
await browser.close();
server.close();
