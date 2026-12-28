// A damaged or unreadable data file is never read as empty and never saved over. Temporary folders, made-up data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStore, EMPTY } from "../lib/store.mjs";

test("a save over a damaged file is refused and the file stays as it is", async () => {
  const dir = mkdtempSync(join(tmpdir(), "splitter-")), file = join(dir, "splitter.json");
  const store = createStore(dir);
  writeFileSync(file, "{half");
  await assert.rejects(store.readData(), /damaged/);
  await assert.rejects(store.writeData({ ...EMPTY() }), /damaged/);
  assert.equal(readFileSync(file, "utf8"), "{half");
  rmSync(dir, { recursive: true, force: true });
});
