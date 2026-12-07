// Two more example pairs for the mashup tool. Kevin MacLeod's own MP3 files are larger than the
// source may carry, so the build downloads each one with its URL and sha256 pinned into dist/examples/
// (served from the site's own origin); the page only loads a file when a visitor picks that pair.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "https://incompetech.com/music/royalty-free/mp3-royaltyfree/";
const FILES = [
  ["fluffing-a-duck.mp3", "Fluffing%20a%20Duck.mp3", "cb23b1833c35e391de10d998d6a40cfc760565ce31d23014c86025523ca8239b"],
  ["monkeys-spinning-monkeys.mp3", "Monkeys%20Spinning%20Monkeys.mp3", "a5bb345c23849ad0786aa0bc5157a9f2d4039660fe00282e55754d475f36dc14"],
  ["carefree.mp3", "Carefree.mp3", "8433b770a630d9b1594fd484442c677907ece899a4d149954cd2e74fd733e311"],
  ["local-forecast.mp3", "Local%20Forecast.mp3", "c0b120cb91a62468f5024162c8942dd2310696c076b6a1df2b88892350575b87"],
];

const sha = (b) => createHash("sha256").update(b).digest("hex");

export async function fetchExamples(distDir = "dist") {
  const dir = join(distDir, "examples");
  mkdirSync(dir, { recursive: true });
  for (const [name, remote, hash] of FILES) {
    const out = join(dir, name);
    try {
      if (sha(readFileSync(out)) === hash) continue;
    } catch {}
    let bytes;
    for (let attempt = 1; attempt <= 8 && !bytes; attempt++) {
      try {
        const res = await fetch(BASE + remote, {
          headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36" },
          signal: AbortSignal.timeout(120000),
        });
        if (!res.ok) throw new Error(`${name}: ${res.status}`);
        bytes = Buffer.from(await res.arrayBuffer());
      } catch (error) {
        console.warn(`examples: ${name} attempt ${attempt} failed: ${error.message}`);
        if (attempt < 8) await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
    if (!bytes) throw new Error(`${name}: could not download after 8 attempts`);
    if (sha(bytes) !== hash) throw new Error(`${name}: checksum mismatch`);
    writeFileSync(out, bytes);
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  await fetchExamples("dist");
}
