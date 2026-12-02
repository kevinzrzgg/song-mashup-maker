import { chromium } from 'playwright';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const root = process.cwd();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml' };
const missing = [];
const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  try {
    const data = await readFile(join(root, 'dist', p));
    res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    if (!missing.includes(p)) missing.push(p);
    res.writeHead(404); res.end('no');
  }
});
await new Promise((r) => server.listen(4199, r));
const browser = await chromium.launch();
const m = await browser.newPage({ viewport: { width: 375, height: 720 } });
await m.goto('http://localhost:4199/', { waitUntil: 'networkidle' });
await m.click('.site-header .menu');
await m.waitForTimeout(300);
const drawer = await m.evaluate(() => {
  const panel = document.querySelector('.menu-panel');
  return {
    panelDisplay: panel ? getComputedStyle(panel).display : 'no-panel',
    panelHiddenAttr: panel ? panel.hidden : 'no-panel',
    panelLinks: panel ? panel.querySelectorAll('a').length : 0,
    expanded: document.querySelector('.site-header .menu')?.getAttribute('aria-expanded'),
  };
});
console.log('DRAWER after click:', JSON.stringify(drawer));
console.log('MISSING URLS:', JSON.stringify(missing));
await browser.close();
server.close();
