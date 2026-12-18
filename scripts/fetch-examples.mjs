// Two more example pairs for the mashup tool. Kevin MacLeod's own MP3 files are larger than the
// source may carry, so the build downloads each one with its URL and sha256 pinned into dist/examples/
// (served from the site's own origin); the page only loads a file when a visitor picks that pair.
// incompetech.com accepts connections slowly, so global fetch fails with UND_ERR_CONNECT_TIMEOUT
// while curl succeeds: this downloads over node:https with a long socket timeout, keeps the bytes
// already received and resumes with a Range request on the next attempt (2026-12-13 build check
// lost carefree.mp3 to eight aborted downloads).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { join } from "node:path";

const BASE = "https://incompetech.com/music/royalty-free/mp3-royaltyfree/";
const FILES = [
  ["fluffing-a-duck.mp3", "Fluffing%20a%20Duck.mp3", "cb23b1833c35e391de10d998d6a40cfc760565ce31d23014c86025523ca8239b"],
  ["monkeys-spinning-monkeys.mp3", "Monkeys%20Spinning%20Monkeys.mp3", "a5bb345c23849ad0786aa0bc5157a9f2d4039660fe00282e55754d475f36dc14"],
  ["carefree.mp3", "Carefree.mp3", "8433b770a630d9b1594fd484442c677907ece899a4d149954cd2e74fd733e311"],
  ["local-forecast.mp3", "Local%20Forecast.mp3", "c0b120cb91a62468f5024162c8942dd2310696c076b6a1df2b88892350575b87"],
];

const ATTEMPTS = 8;
const TIMEOUT_MS = 180000;
const sha = (b) => createHash("sha256").update(b).digest("hex");

// One attempt: fetch from `offset` and resolve with the bytes received before any failure
// (the caller keeps them for the next attempt's Range request) or throw before any arrive.
function attempt(url, offset, name) {
  return new Promise((resolve, reject) => {
    const headers = {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36",
      Accept: "*/*",
    };
    if (offset > 0) headers.Range = `bytes=${offset}-`;
    const req = httpsRequest(url, { headers, timeout: TIMEOUT_MS }, (res) => {
      const status = res.statusCode;
      if (status === 200 && offset > 0) {
        res.resume();
        return resolve({ restart: true });
      }
      if (status !== 200 && status !== 206) {
        res.resume();
        return reject(new Error(`${name}: ${status}`));
      }
      const chunks = [];
      let received = offset;
      res.on("data", (c) => {
        chunks.push(c);
        received += c.length;
      });
      res.on("error", (error) => resolve({ chunk: Buffer.concat(chunks), after: received, error }));
      res.on("end", () => resolve({ chunk: Buffer.concat(chunks), after: received }));
    });
    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error(`${name}: socket timeout`)));
    req.on("error", reject);
    req.end();
  });
}

async function download(name, remote, hash, out) {
  // An exact copy already on disk (this run or a partial rebuild) needs nothing.
  try {
    if (sha(readFileSync(out)) === hash) return;
  } catch {}
  let bytes = Buffer.alloc(0);
  let received = 0;
  for (let attemptNo = 1; attemptNo <= ATTEMPTS; attemptNo++) {
    try {
      const result = await attempt(BASE + remote, received, name);
      if (result.restart) {
        received = 0;
        bytes = Buffer.alloc(0);
        continue;
      }
      bytes = Buffer.concat([bytes, result.chunk]);
      received = result.after;
      if (result.error) throw result.error;
      if (sha(bytes) !== hash) throw new Error(`${name}: checksum mismatch`);
      writeFileSync(out, bytes);
      return;
    } catch (error) {
      console.warn(`examples: ${name} attempt ${attemptNo} failed at ${received} bytes: ${error.message}`);
      if (attemptNo < ATTEMPTS) await new Promise((r) => setTimeout(r, Math.min(3000 * attemptNo, 15000)));
    }
  }
  // An unreachable host must not stop the whole build: every other page, the tool and the API
  // still ship, and the next build retries this file (2026-12-18 build check lost the site to
  // connection timeouts). The page's own loader tells a visitor why a pair did not start.
  console.warn(`examples: ${name} could not be downloaded after ${ATTEMPTS} attempts (${received} bytes received); left for the next build`);
}
}

export async function fetchExamples(distDir = "dist") {
  const dir = join(distDir, "examples");
  mkdirSync(dir, { recursive: true });
  for (const [name, remote, hash] of FILES) {
    await download(name, remote, hash, join(dir, name));
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  await fetchExamples("dist");
}
