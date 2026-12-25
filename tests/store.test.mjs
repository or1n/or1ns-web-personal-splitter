// The data file, in temp folders only (never the real userdata).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clean, createStore, adoptOld, LIMITS } from "../lib/store.mjs";
import { demoState } from "../js/demo.mjs";

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), "splitter-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const event = (over) => ({ id: "e", name: "n", currency: "EUR", people: [], sources: [], rates: {}, expenses: [], ...over });

test("clean keeps the demo data and the rate's target currency", () => {
  assert.equal(clean(demoState()).events[0].expenses.length, 7);
  const x = { id: "x", amount: 1, currency: "GBP", rate: 2, rateTo: "EUR", paidBy: "a" };
  assert.equal(clean({ events: [event({ expenses: [x] })] }).events[0].expenses[0].rateTo, "EUR");
});

test("a bad currency is a 400, not EUR", () => {
  for (const body of [{ events: [event({ currency: "US" })] }, { events: [event({ expenses: [{ currency: "$" }] })] }, { base: "x", events: [] }]) assert.throws(() => clean(body), { status: 400 });
});

test("over a limit is a 413, nothing is cut", () => {
  assert.throws(() => clean({ events: Array.from({ length: LIMITS.events + 1 }, () => event()) }), { status: 413 });
  assert.throws(() => clean({ events: [event({ people: Array.from({ length: LIMITS.people + 1 }, () => ({})) })] }), { status: 413 });
});

test("a stored file is only replaced with its own stamp", async (t) => {
  const store = createStore(await temp(t));
  const { saved } = await store.writeData({ events: [event()] }, "main");
  for (const base_saved of [undefined, null, "old"]) await assert.rejects(store.writeData({ base_saved, events: [] }, "main"), { status: 409 });
  await assert.rejects(store.writeData({ base_saved: saved, events: [event({ currency: "?" })] }, "main"), { status: 400 });
  assert.equal((await store.readData("main")).events.length, 1);
  const next = await store.writeData({ base_saved: saved, events: [] }, "main");
  assert.notEqual(next.saved, saved);
});

test("old Reiskas data is added once, per profile, without overwriting or removing anything", async (t) => {
  const root = await temp(t), old = join(root, "reiskas"), dir = join(root, "splitter");
  await mkdir(join(old, "profiles", "p"), { recursive: true });
  await writeFile(join(old, "reiskas.json"), "main");
  await writeFile(join(old, "profiles", "p", "reiskas.json"), "p");
  await mkdir(dir);
  await writeFile(join(dir, "keep.txt"), "mine");
  await writeFile(join(old, "keep.txt"), "old");
  assert.equal(adoptOld(dir, [old]), true);
  assert.equal(await readFile(join(dir, "splitter.json"), "utf8"), "main");
  assert.equal(await readFile(join(dir, "profiles", "p", "splitter.json"), "utf8"), "p");
  assert.equal(await readFile(join(dir, "keep.txt"), "utf8"), "mine");
  assert.ok(existsSync(join(old, "reiskas.json")));
  await writeFile(join(dir, "splitter.json"), "new");
  assert.equal(adoptOld(dir, [old]), false);
  assert.equal(await readFile(join(dir, "splitter.json"), "utf8"), "new");
});
