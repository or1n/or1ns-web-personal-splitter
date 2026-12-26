import test from "node:test";
import assert from "node:assert/strict";
import { statusOf, listSplits, lastDay } from "../js/splits.mjs";
import { clean } from "../lib/store.mjs";

const split = (name, more = {}) => ({ id: name, name, currency: "EUR", created: "2026-01-01T00:00:00.000Z", people: [{ id: "p", name: "Mum" }], expenses: [], ...more });
const all = [
  split("Gambia", { paidOn: "2026-12-20", expenses: [{ title: "Hotel", date: "2026-11-02" }] }),
  split("Dinner", { expenses: [{ title: "Pizza", date: "2026-12-01" }] }),
  split("Old trip", { closed: true, paidOn: "2025-05-05" }),
];

test("a split is open, paid or archived, and archived wins", () => {
  assert.deepEqual(all.map(statusOf), ["paid", "open", "archived"]);
});

test("each view shows its own splits, newest first", () => {
  assert.deepEqual(listSplits(all).map((e) => e.name), ["Dinner", "Gambia"]);
  assert.deepEqual(listSplits(all, { view: "paid" }).map((e) => e.name), ["Gambia"]);
  assert.deepEqual(listSplits(all, { view: "archived" }).map((e) => e.name), ["Old trip"]);
  assert.equal(lastDay(all[2]), "2026-01-01");
});

test("the search looks at names, people and expenses", () => {
  assert.deepEqual(listSplits(all, { q: "hotel" }).map((e) => e.name), ["Gambia"]);
  assert.equal(listSplits(all, { q: "mum" }).length, 2);
  assert.equal(listSplits(all, { q: "nothing" }).length, 0);
});

test("the store keeps a paid day and drops a bad one", () => {
  const saved = clean({ events: [split("a", { paidOn: "2026-12-20", closed: true }), split("b", { paidOn: "yesterday" })] }).events;
  assert.equal(saved[0].paidOn, "2026-12-20");
  assert.equal(saved[0].closed, true);
  assert.equal("paidOn" in saved[1], false);
});
