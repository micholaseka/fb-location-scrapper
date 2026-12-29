import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeJsonAtomic } from "./scraperStorage.js";
import {
  formatProgressMessage,
  parseProgressMessage,
} from "./renderer/progress.js";

const progressLine = formatProgressMessage(3, 20, "Kota Bandung");
assert.equal(progressLine, "@@PROGRESS|3|20|Kota Bandung");
assert.deepEqual(parseProgressMessage(progressLine), {
  current: 3,
  total: 20,
  keyword: "Kota Bandung",
});
assert.equal(parseProgressMessage("3/20 lokasi"), null);
assert.equal(parseProgressMessage("@@PROGRESS|x|20"), null);
assert.equal(parseProgressMessage("@@PROGRESS|2|0"), null);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scraper-storage-"));
const file = path.join(dir, "nested", "results.json");
try {
  writeJsonAtomic(file, [{ keyword: "A" }]);
  assert.equal(fs.readFileSync(file, "utf8"), JSON.stringify([{ keyword: "A" }], null, 2));
  writeJsonAtomic(file, [{ keyword: "B" }]);
  assert.equal(fs.readFileSync(file, "utf8"), JSON.stringify([{ keyword: "B" }], null, 2));
  const leftovers = fs
    .readdirSync(path.dirname(file))
    .filter((name) => name.endsWith(".tmp"));
  assert.deepEqual(leftovers, []);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log("Scraper runtime self-check passed");
