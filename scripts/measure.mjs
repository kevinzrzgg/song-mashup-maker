import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const root = process.cwd();
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
  ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml",
};
const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try {
    const data = await readFile(join(root, "dist", p));
    res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("no");
  }
});
await new Promise((r) => server.listen(4199, r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
for (const path of ["/pricing/", "/refunds/"]) {
  await page.goto("http://localhost:4199" + path, { waitUntil: "networkidle" });
  const xs = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll("article.page > *").forEach((el) => {
      const first = el.querySelector("h1,h2,h3,p,li,summary,td,th,button,a") ?? el;
      out.push(`${el.tagName}.${String(el.className).slice(0, 18)} x=${Math.round(first.getBoundingClientRect().x)} "${(first.textContent || "").trim().slice(0, 24)}"`);
    });
    return out;
  });
  console.log(path);
  xs.forEach((row) => console.log("  ", row));
}
const m = await browser.newPage({ viewport: { width: 375, height: 720 } });
await m.goto("http://localhost:4199/", { waitUntil: "networkidle" });
const header = await m.evaluate(() => {
  const links = document.querySelector(".site-header .links");
  const menu = document.querySelector(".site-header .menu");
  const bar = document.querySelector(".bar-row");
  const btn = document.querySelector(".site-header .menu");
  if (btn) btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const panel = document.querySelector(".menu-panel");
  return {
    linksDisplay: links ? getComputedStyle(links).display : "absent",
    menuDisplay: menu ? getComputedStyle(menu).display : "absent",
    barHeight: bar ? Math.round(bar.getBoundingClientRect().height) : -1,
    barScrollW: bar ? bar.scrollWidth : -1,
    clientW: document.documentElement.clientWidth,
    panelDisplayAfterClick: panel ? getComputedStyle(panel).display : "absent",
    panelLinks: panel ? panel.querySelectorAll("a").length : -1,
  };
});
console.log("mobile header", JSON.stringify(header));
await browser.close();
server.close();
