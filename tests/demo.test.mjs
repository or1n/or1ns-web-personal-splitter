import test from "node:test";
import assert from "node:assert/strict";
import { demoState } from "../js/demo.mjs";
import { owed, paid } from "../js/calc.mjs";

test("the example trip adds up: everyone's shares equal what was paid", () => {
  const e = demoState().events[0];
  assert.ok(e.expenses.length >= 5 && e.people.length === 3);
  const sum = (o) => Object.values(o).reduce((t, v) => t + v, 0);
  for (const x of e.expenses) assert.equal(sum(owed(x)), sum(paid(x)), x.title);
});
