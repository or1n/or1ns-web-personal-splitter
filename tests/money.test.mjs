// Money rules: balances sum to zero, nothing is silently rescaled, a rate is never reused for another settle currency.
import test from "node:test";
import assert from "node:assert/strict";
import { balances, paidTotals, shareTotals, paid, problems, unbalanced, rateOf, rebase, withRate, upsert } from "../js/calc.mjs";
import { eventCsv, cell } from "../js/csv.mjs";
import { createSaver } from "../../../shared/js/saver.mjs";

const people = [{ id: "a" }, { id: "b" }, { id: "c" }];
const sum = (o) => Object.values(o).reduce((t, v) => t + v, 0);
const x = (over) => ({ id: "x", amount: 100, currency: "EUR", paidBy: "a", split: { mode: "equal", who: { a: 1, b: 1 } }, ...over });
const event = (...expenses) => ({ currency: "EUR", people, expenses, rates: {}, sources: [] });

test("payers that do not add up are refused and never rescaled", () => {
  const e = x({ paidBy: { a: 10, b: 10 } });
  assert.ok(problems(e, people).some((m) => m.includes("20")));
  assert.deepEqual(paid(e), { a: 1000, b: 1000 });
  const r = balances(event(e), {}, "EUR");
  assert.equal(r.invalid.length, 1);
  assert.deepEqual(r.net, { a: 0, b: 0, c: 0 });
});

test("zero shares, zero percent and wrong exact amounts are refused and left out", () => {
  for (const split of [{ mode: "shares", who: { a: 0, b: 0 } }, { mode: "percent", who: { a: 0 } }, { mode: "exact", who: { a: 10, b: 10 } }, { mode: "equal", who: {} }]) {
    const e = x({ split });
    assert.ok(problems(e, people).length, split.mode);
    assert.ok(unbalanced(e), split.mode);
    assert.equal(balances(event(e), {}, "EUR").net.a, 0);
  }
});

test("currency codes are checked", () => {
  for (const currency of ["US", "$", "eur", ""]) assert.ok(problems(x({ currency }), people).length, currency);
});

test("balances sum to zero and paid - share = balance, also with several payers in a foreign currency", () => {
  const rates = { USD: 0.8731 }, list = [];
  for (let i = 1; i <= 60; i++) list.push(x({ id: "x" + i, currency: "USD", amount: (i * 3) / 100, paidBy: { a: i / 100, b: i / 100, c: i / 100 }, split: { mode: "shares", who: { a: 1, b: 2, c: 4 } } }));
  const e = event(...list), { net, invalid } = balances(e, rates, "EUR"), p = paidTotals(e, rates, "EUR"), s = shareTotals(e, rates, "EUR");
  assert.equal(invalid.length, 0);
  assert.equal(sum(net), 0);
  for (const id of ["a", "b", "c"]) assert.equal(p[id] - s[id], net[id]);
});

test("changing the settle currency does not reuse any rate, and changing back restores own rates", () => {
  const e = event(x({ currency: "GBP", rate: 1.17 }));
  e.rates = { GBP: { rate: 1.2, manual: true } };
  rebase(e, "USD");
  assert.deepEqual(e.rates, {});
  assert.equal(e.expenses[0].rateTo, "EUR");
  assert.equal(rateOf(e.expenses[0], {}, "USD"), null);
  assert.equal(balances(e, {}, "USD").missing.length, 1);
  assert.equal(withRate(x({ currency: "GBP" }), 0, e.expenses[0], "USD").rateTo, "EUR", "an edit keeps the earlier rate");
  assert.equal(withRate(x({ currency: "GBP" }), 1.3, e.expenses[0], "USD").rateTo, "USD");
  rebase(e, "EUR");
  assert.equal(rateOf(e.expenses[0], {}, "EUR"), 1.17);
});

test("an edited expense that was deleted meanwhile is added, not dropped", () => {
  assert.equal(upsert([], x()).length, 1);
  assert.equal(upsert([x()], x({ amount: 2 })).length, 1);
});

test("CSV neutralises formulas in text and keeps numbers", () => {
  assert.equal(cell("=1+1"), '"\'=1+1"');
  assert.equal(cell("@x"), '"\'@x"');
  assert.equal(cell(-5), '"-5"');
  assert.ok(eventCsv(event(x({ title: "+cmd" })), {}).includes('"\'+cmd"'));
});

test("an edit made while a save is on its way is sent after it, one request at a time", async () => {
  let release, inFlight = 0, posts = 0, done = 0;
  const saver = createSaver({ eager: true, setT: () => 1, clearT: () => {}, onResult: (r, i) => { assert.equal(r, "ok"); if (!i.pending) done++; },
    send: () => { assert.equal(inFlight++, 0); posts++; return new Promise((r) => { release = () => { inFlight--; r(); }; }); } });
  saver.touch();
  const first = saver.flush();
  saver.touch();
  saver.flush();
  assert.equal(posts, 1);
  release();
  await new Promise((r) => setImmediate(r));
  assert.equal(posts, 2);
  release();
  await first;
  assert.equal(done, 1);
  assert.equal(saver.unsaved, false);
});

test("a failed save stays pending", async () => {
  let failed = 0;
  const saver = createSaver({ eager: true, setT: () => 1, clearT: () => {}, onResult: (r) => { assert.equal(r, "error"); failed++; }, send: async () => { throw new Error("off"); } });
  saver.touch();
  await saver.flush();
  assert.equal(failed, 1);
  assert.equal(saver.unsaved, true);
});
