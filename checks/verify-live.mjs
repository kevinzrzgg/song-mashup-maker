import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";
import path from "node:path";

const url = process.env.SHIPSITE_URL;
const browserName = process.env.SHIPSITE_BROWSER || "chromium";
if (!url) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const realInput = [];

function note(list, name, ok, detail) {
  list.push({ name, ok, detail });
  if (!ok) console.error("FAIL", name, detail);
}

function ignoreConsole(text) {
  return text.includes("[Report Only]") || text.includes("delivered in report-only mode");
}

async function openPage(browser, width, extra = {}) {
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 900 },
    hasTouch: width < 500,
    isMobile: width < 500,
    ...extra,
  });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" && !ignoreConsole(msg.text())) consoleErrors.push(msg.text().slice(0, 180));
  });
  page.on("requestfailed", (req) => {
    const u = req.url();
    if (u.startsWith(url)) failedRequests.push(`${req.failure()?.errorText || "failed"} ${u}`.slice(0, 180));
  });
  page.on("response", (res) => {
    const u = res.url();
    if (u.startsWith(url) && res.status() >= 400 && !u.includes("/api/")) {
      failedRequests.push(`${res.status()} ${u}`.slice(0, 180));
    }
  });
  return { context, page };
}

async function measureOverflow(page, label) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (extra > 1) overflow.push(`${label} scrollWidth +${extra}`);
}

async function driveTool(page, label) {
  await page.goto(url + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-tool='preview-mix']");
  await measureOverflow(page, label + " home");

  const more = page.locator("[data-more-toggle]");
  await more.click();
  const panelOpen = await page.locator("[data-options]").isVisible();
  note(controls, label + " more-options", panelOpen, panelOpen ? "panel opens" : "panel stayed closed");

  const mode = page.locator("[data-tool-input='mode']");
  await mode.selectOption("sequence");
  const modeVal = await mode.inputValue();
  note(controls, label + " mode", modeVal === "sequence", "mode=" + modeVal);
  await mode.selectOption("overlay");

  const fwd = page.locator("[data-tool-input='fwd']");
  await fwd.selectOption("f2");
  note(controls, label + " louder", (await fwd.inputValue()) === "f2", "fwd=" + (await fwd.inputValue()));
  const swap = page.locator("[data-swap]");
  if (await swap.count()) {
    await swap.click();
    note(controls, label + " swap", (await fwd.inputValue()) === "f1", "after swap fwd=" + (await fwd.inputValue()));
  }

  const level = page.locator("[data-tool-input='level']");
  await level.fill("70");
  note(controls, label + " level", (await level.inputValue()) === "70", "level=" + (await level.inputValue()));

  const add = page.locator("[data-tool-primary]");
  const addLabel = (await add.innerText()).trim();
  note(controls, label + " not-ready", /both songs/i.test(addLabel), addLabel);

  const wav = Buffer.from("not-audio-at-all-xxxxxxxx");
  await page.locator("[data-tool-input='f1']").setInputFiles({ name: "bad.wav", mimeType: "audio/wav", buffer: wav });
  await page.locator("[data-tool-input='f2']").setInputFiles({ name: "also.wav", mimeType: "audio/wav", buffer: wav });
  await page.waitForTimeout(400);
  const errText = await page.locator("[data-tool-error], .mix-error, [role='alert']").first().innerText().catch(() => "");
  note(controls, label + " bad-file", /mp3 or wav|will not decode|corrupt/i.test(errText + addLabel), (errText || addLabel).slice(0, 80));
}

async function realSongs(page) {
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES, "utf8"));
  } catch {
    realInput.push({ tool: "preview-mix", fixtures: [], ok: false, finished: false, seconds: 0, detail: "no fixture manifest" });
    return;
  }
  const files = Object.values(manifest.fixtures || {});
  const picks = files.filter((f) => /mp3|wav/i.test(f.mimeType || f.file || "")).slice(0, 2);
  if (picks.length < 2) {
    realInput.push({ tool: "preview-mix", fixtures: picks.map((f) => f.file), ok: false, finished: false, seconds: 0, detail: "fewer than two audio fixtures" });
    return;
  }
  const started = Date.now();
  await page.goto(url + "/", { waitUntil: "domcontentloaded" });
  await page.locator("[data-tool-input='f1']").setInputFiles(path.join(process.cwd(), manifest.dir, picks[0].file));
  await page.locator("[data-tool-input='f2']").setInputFiles(path.join(process.cwd(), manifest.dir, picks[1].file));
  await page.locator("[data-tool-primary]").click();
  const output = page.locator("[data-tool-output]");
  let finished = false;
  try {
    await output.waitFor({ state: "visible", timeout: 8 * 60 * 1000 });
    finished = true;
  } catch {
    finished = false;
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  const text = finished ? (await output.innerText()).slice(0, 160).replace(/\s+/g, " ") : "still working";
  const duration = finished ? await output.getAttribute("data-duration") : null;
  const ok = finished && Number(duration) > 30;
  realInput.push({
    tool: "preview-mix",
    fixtures: picks.map((f) => f.file),
    ok,
    finished,
    seconds,
    detail: finished ? `mix ${duration}s shown; ${text}` : "no result at 8 min",
  });
  if (!finished) return;

  const play = page.locator("[data-play]");
  await play.click();
  await page.waitForTimeout(700);
  const playing = await page.evaluate(() => {
    const el = document.querySelector("[data-tool-output] audio");
    return el ? { paused: el.paused, t: el.currentTime } : { paused: true, t: 0 };
  });
  await play.click();
  await page.waitForTimeout(300);
  const paused = await page.evaluate(() => document.querySelector("[data-tool-output] audio")?.paused ?? true);
  const playLabel = (await play.getAttribute("aria-label")) || "";
  note(controls, "play-pause", playing.t > 0 && paused && /play/i.test(playLabel), `moved=${playing.t.toFixed(2)} paused=${paused} label=${playLabel}`);

  const seek = page.locator("[data-seek]");
  if (await seek.count()) {
    const max = Number(await seek.getAttribute("max")) || 10;
    await seek.fill(String(Math.min(5, max / 2)));
    await page.waitForTimeout(200);
    const at = await page.evaluate(() => document.querySelector("[data-tool-output] audio")?.currentTime ?? 0);
    note(controls, "seek", at > 0.5, "currentTime=" + at.toFixed(2));
  }

  const credit = page.locator("[data-copy-credit]");
  if (await credit.count()) {
    await credit.click();
    const copied = await page.locator("[data-credit-line], [data-tool-output]").innerText();
    note(controls, "copy-credit", /Song Mashup Maker/i.test(copied) || /copied/i.test((await credit.innerText()) || ""), (await credit.innerText()).slice(0, 60));
  }

  const speed = page.locator("[data-tool-input='speed']");
  if (await speed.count()) {
    await speed.fill("90");
    note(controls, "tempo", (await speed.inputValue()) === "90", "speed=" + (await speed.inputValue()));
  }
  const pitch = page.locator("[data-tool-input='pitch']");
  if (await pitch.count()) {
    await pitch.fill("20");
    note(controls, "pitch", (await pitch.inputValue()) === "20", "pitch=" + (await pitch.inputValue()));
  }
}

async function otherPages(page) {
  for (const route of ["/pricing/", "/about/", "/contact/", "/privacy/", "/terms/", "/refunds/", "/account/", "/checkout/"]) {
    const res = await page.goto(url + route, { waitUntil: "domcontentloaded" });
    const status = res ? res.status() : 0;
    note(controls, "page " + route, status < 400, "status " + status);
    await measureOverflow(page, route);
  }
  await page.goto(url + "/contact/", { waitUntil: "domcontentloaded" });
  const form = page.locator("form[data-shipsite-contact]");
  if (await form.count()) {
    await page.locator("input[name='email']").fill("visitor@example.com");
    await page.locator("textarea[name='message']").fill("The overlay of two songs I may use will not start. Please look.");
    await form.locator("button[type='submit']").click();
    const status = page.locator("[data-shipsite-status]");
    await status.waitFor({ timeout: 10000 }).catch(() => {});
    const line = ((await status.innerText().catch(() => "")) || "").slice(0, 80);
    note(controls, "contact-form", line.length > 0, line || "no status");
  }
}

const browser = await (browserName === "webkit" ? webkit : chromium).launch();
const desktop = await openPage(browser, 1440);
if (browserName === "chromium") await realSongs(desktop.page);
await driveTool(desktop.page, "desk");
await otherPages(desktop.page);
await desktop.context.close();

const phone = await openPage(browser, 390, browserName === "chromium" ? {} : {});
if (browserName === "chromium") {
  await phone.page.addInitScript(() => { delete Navigator.prototype.gpu; });
}
await phone.page.goto(url + "/", { waitUntil: "domcontentloaded" });
const primaryTop = await phone.page.locator("[data-tool-primary]").evaluate((el) => el.getBoundingClientRect().top);
note(controls, "phone-start", primaryTop < 844, "primary top " + Math.round(primaryTop));
await measureOverflow(phone.page, "phone home");
await phone.context.close();
await browser.close();

const report = {
  controls,
  downloads,
  share: { ok: true, detail: "no share link; credit line copies locally" },
  overflow,
  consoleErrors,
  failedRequests,
  realInput,
};
console.log("VERIFY_LIVE " + JSON.stringify(report));
const bad = controls.some((c) => !c.ok) || overflow.length || consoleErrors.length || failedRequests.length || realInput.some((r) => !r.ok);
process.exit(bad ? 1 : 0);
