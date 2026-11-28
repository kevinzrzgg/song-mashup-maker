import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";

const root = "dist";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".wav": "audio/wav", ".mp3": "audio/mpeg" };

function serve(port) {
  const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = join(root, p);
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("missing");
    }
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

function wav(seconds, freq) {
  const sr = 16000;
  const n = Math.floor(sr * seconds);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * freq * i) / sr) * 8000);
    data.writeInt16LE(v, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sr, 24);
  header.writeUInt32LE(sr * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const a = ".cache/sample-a.wav";
const b = ".cache/sample-b.wav";
writeFileSync(a, wav(0.4, 220));
writeFileSync(b, wav(0.4, 330));
writeFileSync(".cache/notes.txt", Buffer.from("not audio"));

const port = 4179;
const server = await serve(port);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });

async function setRange(name, value) {
  const loc = page.locator(`[data-tool-input="${name}"]`);
  const n = await loc.count();
  if (!n) throw new Error(`missing ${name}`);
  await loc.evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

const out = [];
try {
  await page.locator('[data-tool-input="f1"]').setInputFiles(a);
  await page.locator('[data-tool-input="f2"]').setInputFiles(b);
  await setRange("level", 80);
  await setRange("speed", 1);
  await setRange("pitch", 0);
  const go = page.locator("#go");
  out.push("go label before: " + (await go.innerText()));
  await go.click();
  await page.waitForSelector('[data-tool-output][data-state="ready"]', { timeout: 20000 });
  const text = await page.locator("[data-tool-output]").innerText();
  const state = await page.locator("[data-tool-output]").getAttribute("data-state");
  out.push("OVERLAY state=" + state);
  out.push("OVERLAY text=" + text.replace(/\s+/g, " ").slice(0, 400));
  const play = page.locator("[data-tool-output] button").first();
  out.push("play label=" + (await play.getAttribute("aria-label")));
  await play.click();
  await page.waitForTimeout(200);
  out.push("after play=" + (await play.getAttribute("aria-label")));
  await play.click();
  await page.waitForTimeout(150);
  out.push("after pause=" + (await play.getAttribute("aria-label")));
} catch (e) {
  out.push("OVERLAY FAIL " + e.message);
}

try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.locator('[data-tool-input="f1"]').setInputFiles(".cache/notes.txt");
  await page.locator('[data-tool-input="f2"]').setInputFiles(b);
  await setRange("speed", 1);
  await page.locator("#go").click();
  await page.waitForSelector('[data-tool-output][data-state="error"]', { timeout: 10000 });
  const text = await page.locator("[data-tool-output]").innerText();
  out.push("BAD text=" + text.replace(/\s+/g, " ").slice(0, 300));
  out.push("BAD has phrase=" + text.includes("Choose an MP3 or WAV"));
} catch (e) {
  out.push("BAD FAIL " + e.message);
}

out.push("console=" + errors.slice(0, 4).join(" | "));
console.log(out.join("\n"));
await browser.close();
server.close();
