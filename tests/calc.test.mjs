import assert from "node:assert/strict";
import { apportion, owed, paid, rateOf, balances, settle, shareTotals, byActivity, paidTotals, problems } from "../js/calc.mjs";

// apportion adds up exactly
assert.deepEqual(apportion(100, [1, 1, 1]), [34, 33, 33]);
assert.equal(apportion(1001, [3, 3, 4]).reduce((a, b) => a + b, 0), 1001);

// equal, percent, shares, exact
assert.deepEqual(owed({ amount: 30, split: { mode: "equal", who: { a: 1, b: 1, c: 1 } } }), { a: 1000, b: 1000, c: 1000 });
assert.deepEqual(owed({ amount: 100, split: { mode: "percent", who: { a: 70, b: 30 } } }), { a: 7000, b: 3000 });
assert.deepEqual(owed({ amount: 90, split: { mode: "shares", who: { a: 2, b: 1 } } }), { a: 6000, b: 3000 });
assert.deepEqual(owed({ amount: 10, split: { mode: "exact", who: { a: 4, b: 6 } } }), { a: 400, b: 600 });

// paid: one payer, several payers
assert.deepEqual(paid({ amount: 10, paidBy: "a" }), { a: 1000 });
assert.deepEqual(paid({ amount: 10, paidBy: { a: 6, b: 4 } }), { a: 600, b: 400 });

// rates: own beats table, base is 1, unknown is null
assert.equal(rateOf({ currency: "EUR" }, {}, "EUR"), 1);
assert.equal(rateOf({ currency: "USD", rate: 0.9 }, { USD: { rate: 0.95 } }, "EUR"), 0.9);
assert.equal(rateOf({ currency: "USD" }, { USD: { rate: 0.95 } }, "EUR"), 0.95);
assert.equal(rateOf({ currency: "JPY" }, {}, "EUR"), null);

// a trip: Ann pays a 90 EUR dinner for three, Bob pays 60 USD (rate 0.9) hotel for Ann and Bob only
const ev = { people: [{ id: "a" }, { id: "b" }, { id: "c" }], expenses: [
  { amount: 90, currency: "EUR", paidBy: "a", split: { mode: "equal", who: { a: 1, b: 1, c: 1 } }, activity: "Dinner" },
  { amount: 60, currency: "USD", paidBy: "b", split: { mode: "equal", who: { a: 1, b: 1 } }, activity: "Hotel" },
] };
const { net, missing } = balances(ev, { USD: { rate: 0.9 } }, "EUR");
assert.equal(missing.length, 0);
assert.equal(Object.values(net).reduce((a, b) => a + b, 0), 0, "balances add up to zero");
assert.deepEqual(net, { a: 9000 - 3000 - 2700, b: 5400 - 3000 - 2700, c: -3000 });
const tx = settle(net);
// everyone ends at zero after the payments
const after = { ...net }; for (const t of tx) { after[t.from] += t.cents; after[t.to] -= t.cents; }
assert.ok(Object.values(after).every((v) => v === 0));
assert.ok(tx.length <= 2);

// missing rate is reported, not guessed
assert.equal(balances({ people: [{ id: "a" }], expenses: [{ amount: 5, currency: "JPY", paidBy: "a", split: { mode: "equal", who: { a: 1 } } }] }, {}, "EUR").missing.length, 1);

// exact pairs cancel in one payment
assert.deepEqual(settle({ a: -500, b: 500 }), [{ from: "a", to: "b", cents: 500 }]);
// a chain a->b->c collapses to a->c
const chain = settle({ a: -1000, b: 0, c: 1000 }); assert.equal(chain.length, 1);
// many people never need more than n-1 payments
const big = settle({ a: -700, b: -300, c: 500, d: 400, e: 100 }); assert.ok(big.length <= 4);
assert.equal(big.reduce((t, x) => t + x.cents, 0), 1000);

// totals
assert.equal(Object.values(shareTotals(ev, { USD: 0.9 }, "EUR")).reduce((a, b) => a + b, 0), 9000 + 5400);
assert.deepEqual(byActivity(ev, { USD: 0.9 }, "EUR"), { Dinner: 9000, Hotel: 5400 });

// checks in words
assert.ok(problems({ amount: 0, split: { mode: "equal", who: {} } }, []).length >= 2);
assert.ok(problems({ amount: 10, paidBy: "a", split: { mode: "percent", who: { a: 60, b: 30 } } }, [{ id: "a" }, { id: "b" }]).some((x) => x.includes("90")));
assert.deepEqual(problems({ amount: 10, paidBy: "a", split: { mode: "equal", who: { a: 1 } } }, [{ id: "a" }]), []);
console.log("splitter calc tests passed");

// Rounding is done once, on the totals, the way a spreadsheet does it: many half cents must not all land on the first person.
{
  const event = {
    currency: "EUR", people: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    expenses: Array.from({ length: 10 }, (_, i) => ({ id: "x" + i, amount: 0.01, currency: "EUR", paidBy: "b", split: { mode: "equal", who: { a: 1, b: 1 } } })),
  };
  assert.deepEqual(shareTotals(event, {}, "EUR"), { a: 5, b: 5 });
  assert.deepEqual(balances(event, {}, "EUR").net, { a: -5, b: 5 });
  assert.deepEqual(paidTotals(event, {}, "EUR"), { a: 0, b: 10 });
}

{
  const event = {
    currency: "EUR", people: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    expenses: Array.from({ length: 30 }, (_, i) => ({ id: "x" + i, amount: 100, currency: "GMD", paidBy: "b", split: { mode: "equal", who: { a: 1, b: 1 } } })),
  };
  const rates = { GMD: 1 / 83 };
  assert.equal(balances(event, rates, "EUR").net.a, -Math.round((30 * 100 * 100) / 83 / 2));
  assert.equal(Object.values(byActivity(event, rates, "EUR")).reduce((s, v) => s + v, 0), Math.round((30 * 100 * 100) / 83));
}
