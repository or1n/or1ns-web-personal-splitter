// Wie Betaalt Wat: the maths. Pure functions, no DOM, tested in tests/calc.test.mjs.
//
// Money is held in whole minor units (cents) so splits add up exactly. A rate is "1 unit of currency = rate units of the base currency".
// An expense can carry its own rate (what you really got at the exchange desk or card); otherwise the event's rate table is used.

export const cents = (v) => Math.round((Number(v) || 0) * 100);
export const fromCents = (c) => c / 100;

/** Split `total` cents over weights with the largest-remainder method, so the parts add up to the total exactly. */
export function apportion(total, weights) {
  const sum = weights.reduce((t, w) => t + w, 0);
  if (!(sum > 0)) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum), base = raw.map(Math.floor);
  let left = total - base.reduce((t, v) => t + v, 0);
  const order = raw.map((r, i) => [r - base[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) base[order[k][1]]++;
  return base;
}

/**
 * Who owes what for one expense, in cents of the expense's own currency.
 * expense.split = { mode: "equal" | "percent" | "exact" | "shares", who: { personId: number } }
 *   equal:   everyone listed in `who` (value ignored) pays the same
 *   percent: value = percent of the total (must add up to 100; the rest is spread by the same weights)
 *   shares:  value = number of shares (2 for a double portion)
 *   exact:   value = amount in the expense currency
 */
export function owed(expense) {
  const total = cents(expense.amount), who = expense.split?.who || {}, ids = Object.keys(who);
  if (!ids.length) return {};
  const mode = expense.split.mode;
  let parts;
  if (mode === "equal") parts = apportion(total, ids.map(() => 1));
  else if (mode === "percent" || mode === "shares") parts = apportion(total, ids.map((id) => Math.max(0, Number(who[id]) || 0)));
  else if (mode === "exact") {
    const given = ids.map((id) => cents(who[id])), sum = given.reduce((t, v) => t + v, 0);
    parts = sum === total ? given : apportion(total, given.map((g) => Math.max(g, 0)));   // an entry that does not add up is scaled to the total, never lost
  } else parts = apportion(total, ids.map(() => 1));
  return Object.fromEntries(ids.map((id, i) => [id, parts[i]]));
}

/** Who paid, in cents: expense.paidBy is a person id (paid all) or { id: amount } for several payers. */
export function paid(expense) {
  const total = cents(expense.amount), p = expense.paidBy;
  if (!p) return {};
  if (typeof p === "string") return { [p]: total };
  const ids = Object.keys(p), given = ids.map((id) => cents(p[id])), sum = given.reduce((t, v) => t + v, 0);
  const parts = sum === total ? given : apportion(total, given.map((g) => Math.max(g, 0)));
  return Object.fromEntries(ids.map((id, i) => [id, parts[i]]));
}

/** Rate of a currency into the base: the expense's own rate, else the table, else 1 for the base itself, else null (unknown). */
export function rateOf(expense, rates, base) {
  const cur = expense.currency || base;
  if (cur === base) return 1;
  const own = Number(expense.rate);
  if (own > 0) return own;
  const r = Number(rates?.[cur]?.rate ?? rates?.[cur]);
  return r > 0 ? r : null;
}

/** Net balance per person in cents of the base currency: positive = is owed money, negative = owes. Also lists expenses with no usable rate. */
export function balances(event, rates = {}, base = "EUR") {
  const net = Object.fromEntries((event.people || []).map((p) => [p.id, 0]));
  const missing = [];
  for (const e of event.expenses || []) {
    const r = rateOf(e, rates, base);
    if (r == null) { missing.push(e); continue; }
    const conv = (c) => Math.round(c * r);
    const pays = paid(e), owes = owed(e);
    // convert each side, then fix the rounding so both sides add to the same total
    const totalBase = Math.round(cents(e.amount) * r);
    const pBase = scaleTo(pays, conv, totalBase), oBase = scaleTo(owes, conv, totalBase);
    for (const [id, c] of Object.entries(pBase)) net[id] = (net[id] ?? 0) + c;
    for (const [id, c] of Object.entries(oBase)) net[id] = (net[id] ?? 0) - c;
  }
  return { net, missing };
}
function scaleTo(map, conv, total) {
  const ids = Object.keys(map); if (!ids.length) return {};
  const parts = apportion(total, ids.map((id) => Math.max(0, map[id])));
  return Object.fromEntries(ids.map((id, i) => [id, parts[i]]));
}

/**
 * Fewest sensible payments to settle everyone: repeatedly the biggest debtor pays the biggest creditor.
 * (Finding the true minimum is NP-hard; this gives at most n-1 payments and often exactly the minimum.) Exact matches are taken first.
 */
export function settle(net) {
  const debt = [], cred = [];
  for (const [id, v] of Object.entries(net)) { if (v < 0) debt.push({ id, v: -v }); else if (v > 0) cred.push({ id, v }); }
  const out = [];
  // pairs that cancel exactly
  for (const d of debt) { const c = cred.find((x) => x.v === d.v && d.v > 0); if (c) { out.push({ from: d.id, to: c.id, cents: d.v }); d.v = 0; c.v = 0; } }
  const D = debt.filter((x) => x.v > 0), C = cred.filter((x) => x.v > 0);
  while (D.length && C.length) {
    D.sort((a, b) => b.v - a.v); C.sort((a, b) => b.v - a.v);
    const d = D[0], c = C[0], t = Math.min(d.v, c.v);
    out.push({ from: d.id, to: c.id, cents: t }); d.v -= t; c.v -= t;
    if (d.v === 0) D.shift(); if (c.v === 0) C.shift();
  }
  return out;
}

/** What each person spent in total (their share of every expense) in base cents, for the "who cost what" table. */
export function shareTotals(event, rates = {}, base = "EUR") {
  const out = Object.fromEntries((event.people || []).map((p) => [p.id, 0]));
  for (const e of event.expenses || []) {
    const r = rateOf(e, rates, base); if (r == null) continue;
    const o = scaleTo(owed(e), (c) => c, Math.round(cents(e.amount) * r));
    for (const [id, c] of Object.entries(o)) out[id] = (out[id] ?? 0) + c;
  }
  return out;
}

/** Totals per activity (holiday day, dinner, hotel) in base cents. */
export function byActivity(event, rates = {}, base = "EUR") {
  const out = {};
  for (const e of event.expenses || []) { const r = rateOf(e, rates, base); if (r == null) continue; const k = e.activity || "Other"; out[k] = (out[k] ?? 0) + Math.round(cents(e.amount) * r); }
  return out;
}

/** Convert a settlement from the base into another currency at a rate (1 base = x other). */
export const convertCents = (c, x) => Math.round(c * x);

/** Check an expense and say what is wrong, in words. Returns [] when it is fine. */
export function problems(e, people = []) {
  const out = [], ids = new Set(people.map((p) => p.id));
  if (!(cents(e.amount) > 0)) out.push("The amount must be more than 0.");
  if (!e.paidBy || (typeof e.paidBy === "object" && !Object.keys(e.paidBy).length)) out.push("Say who paid.");
  const who = e.split?.who || {};
  if (!Object.keys(who).length) out.push("Pick who took part.");
  for (const id of [...Object.keys(who), ...(typeof e.paidBy === "string" ? [e.paidBy] : Object.keys(e.paidBy || {}))]) if (!ids.has(id)) out.push("Someone in this expense is no longer in the group.");
  if (e.split?.mode === "percent") { const s = Object.values(who).reduce((t, v) => t + (Number(v) || 0), 0); if (Math.abs(s - 100) > 0.01) out.push(`The percentages add up to ${+s.toFixed(2)}%, not 100%.`); }
  if (e.split?.mode === "exact") { const s = Object.values(who).reduce((t, v) => t + cents(v), 0); if (s !== cents(e.amount)) out.push(`The amounts add up to ${fromCents(s)}, not ${fromCents(cents(e.amount))}.`); }
  return out;
}
