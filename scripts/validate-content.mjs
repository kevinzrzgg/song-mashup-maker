// Loudly validates every JSON file the site's content and config load from,
// before the build. A one-character syntax error here used to be swallowed by
// loadPageContent, which silently fell back to generic route content and the
// page shipped a fraction of its frozen copy (the home page once rendered 106
// of 1133 frozen words, with no section anchors and no FAQPage JSON-LD). The
// build now fails instead and names the file and the line.
import { readdir, readFile } from "node:fs/promises";

const contentFiles = (await readdir("content"))
  .filter((name) => name.endsWith(".json"))
  .map((name) => `content/${name}`);
const files = ["lib/site-config.json", ...contentFiles];

let failed = false;
for (const file of files) {
  try {
    JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    failed = true;
    console.error(`content JSON invalid: ${file}: ${error.message}`);
  }
}

if (failed) {
  console.error("Fix the JSON named above; the build cannot continue from fallback content.");
  process.exit(1);
}
console.log(`content JSON ok: ${files.length} files`);
