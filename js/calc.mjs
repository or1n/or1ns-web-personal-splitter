// Splitter: the maths. Pure functions, no DOM, tested in tests/calc.test.mjs.
//
// Money is held in whole minor units (cents) so splits add up exactly. A rate is "1 unit of currency = rate units of the base currency".
// An expense can carry its own rate (what you really got at the exchange desk or card); otherwise the event's rate table is used.
// Its rateTo says which currency that rate is into; it is ignored once the event settles in another one. Nothing is ever scaled to fit:
// an expense that does not add up is left out of the totals and reported.
import { STRINGS } from "./i18n-strings.mjs";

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
    const given = ids.map((id) => cents(who[id]));
    parts = given;
  } else parts = apportion(total, ids.map(() => 1));
  return Object.fromEntries(ids.map((id, i) => [id, parts[i]]));
}

/** Who paid, in cents: expense.paidBy is a person id (paid all) or { id: amount } for several payers. */
export function paid(expense) {
  const total = cents(expense.amount), p = expense.paidBy;
  if (!p) return {};
  if (typeof p === "string") return { [p]: total };
  return Object.fromEntries(Object.entries(p).map(([id, v]) => [id, cents(v)]));
}

/** The expense's own rate when it is into `base` (data from before rateTo counts as matching), else null. */
export function ownRate(expense, base) {
  const own = Number(expense?.rate);
  return own > 0 && (!expense.rateTo || expense.rateTo === base) ? own : null;
}

/** Rate of a currency into the base: the expense's own rate, else the table, else 1 for the base itself, else null (unknown). */
export function rateOf(expense, rates, base) {
  const cur = expense.currency || base;
  if (cur === base) return 1;
  const own = ownRate(expense, base);
  if (own) return own;
  const r = Number(rates?.[cur]?.rate ?? rates?.[cur]);
  return r > 0 ? r : null;
}

const sum = (list) => list.reduce((t, v) => t + v, 0);
const percentOff = (values) => Math.abs(sum(values.map((v) => Number(v) || 0)) - 100) > 0.01;

/** True when the expense cannot be booked so that what was paid equals what is owed. */
export function unbalanced(expense) {
  const total = cents(expense.amount);
  if (total === 0) return false;
  const pays = Object.values(paid(expense)), who = Object.values(expense.split?.who || {}), mode = expense.split?.mode;
  if (total < 0 || !pays.length || pays.some((v) => v < 0) || sum(pays) !== total || !who.length) return true;
  if (mode === "exact") return who.some((v) => cents(v) < 0) || sum(who.map(cents)) !== total;
  if (mode === "percent" || mode === "shares") return who.some((v) => Number(v) < 0) || !(sum(who.map((v) => Number(v) || 0)) > 0) || (mode === "percent" && percentOff(who));
  return false;
}

/**
 * Every expense that counts, converted to base cents but NOT rounded: { expense, total, paid, owed }. Money is rounded once, on the
 * totals (roundTo), the way a spreadsheet does it, so half cents do not pile up on whoever comes first in a split.
 */
function booked(event, rates, base) {
  const list = [], missing = [], invalid = [];
  for (const e of event.expenses || []) {
    if (unbalanced(e)) { invalid.push(e); continue; }
    const r = rateOf(e, rates, base);
    if (r == null) { missing.push(e); continue; }
    const total = cents(e.amount) * r;
    list.push({ expense: e, total, paid: scaleTo(paid(e), total), owed: scaleTo(exactOwed(e), total) });
  }
  return { list, missing, invalid };
}
/** The split as unrounded weights (equal parts, percents or shares; amounts for "exact"). */
function exactOwed(e) {
  const who = e.split?.who || {}, mode = e.split?.mode;
  if (mode === "exact") return Object.fromEntries(Object.entries(who).map(([id, v]) => [id, cents(v)]));
  return Object.fromEntries(Object.entries(who).map(([id, v]) => [id, mode === "percent" || mode === "shares" ? Math.max(0, Number(v) || 0) : 1]));
}
function scaleTo(map, total) {
  const ids = Object.keys(map), all = ids.reduce((t, id) => t + map[id], 0);
  return Object.fromEntries(ids.map((id) => [id, all > 0 ? (total * map[id]) / all : 0]));
}
/** Round a map of unrounded cents so the rounded values add up to the rounded sum. */
export function roundTo(map) {
  const ids = Object.keys(map), values = ids.map((id) => map[id]);
  const parts = apportion(Math.round(values.reduce((t, v) => t + v, 0) + 1e-6), values);
  return Object.fromEntries(ids.map((id, i) => [id, parts[i]]));
}
const perPerson = (event) => Object.fromEntries((event.people || []).map((p) => [p.id, 0]));
const addTo = (out, map, sign = 1) => { for (const [id, c] of Object.entries(map)) out[id] = (out[id] ?? 0) + sign * c; };

/** Net balance per person in cents of the base currency: positive = is owed money, negative = owes. Also lists what was left out. */
export function balances(event, rates = {}, base = "EUR") {
  const { missing, invalid } = booked(event, rates, base);
  const net = perPerson(event);
  addTo(net, paidTotals(event, rates, base)); addTo(net, shareTotals(event, rates, base), -1);
  return { net, missing, invalid };
}

/** What each person paid, in base cents (rounded the same way as the shares, so paid - share = balance). */
export function paidTotals(event, rates = {}, base = "EUR") {
  const out = perPerson(event);
  for (const b of booked(event, rates, base).list) addTo(out, b.paid);
  return roundTo(out);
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
  const out = perPerson(event);
  for (const b of booked(event, rates, base).list) addTo(out, b.owed);
  return roundTo(out);
}

/** Totals per activity (holiday day, dinner, hotel) in base cents. */
export function byActivity(event, rates = {}, base = "EUR", other = "Other") {
  const out = {};
  for (const b of booked(event, rates, base).list) { const k = b.expense.activity || other; out[k] = (out[k] ?? 0) + b.total; }
  return roundTo(out);
}

/** Convert a settlement from the base into another currency at a rate (1 base = x other). */
export const convertCents = (c, x) => Math.round(c * x);

/** Change the settle currency without reusing any rate: own rates are marked with the currency they were into, the table is cleared. */
export function rebase(event, to) {
  if (to === event.currency) return;
  for (const x of event.expenses) if (Number(x.rate) > 0 && !x.rateTo) x.rateTo = event.currency;
  event.currency = to;
  event.rates = {};
}

/** The rate fields of a saved expense: the typed rate (into `base`), else an earlier rate for another settle currency is kept. */
export function withRate(exp, typed, old, base) {
  if (typed > 0 && exp.currency !== base) return { ...exp, rate: typed, rateTo: base };
  if (old && old.currency === exp.currency && Number(old.rate) > 0 && old.rateTo && !ownRate(old, base)) return { ...exp, rate: old.rate, rateTo: old.rateTo };
  return { ...exp, rate: null };
}

/** Replace the expense with the same id, or add it when that one is gone. */
export const upsert = (list, exp) => (list.some((y) => y.id === exp.id) ? list.map((y) => (y.id === exp.id ? exp : y)) : [...list, exp]);

const english = (key, params = {}) => Object.entries(params).reduce((s, [k, v]) => s.replace(`{${k}}`, () => String(v)), STRINGS.en[key]);

/** Check an expense and say what is wrong, in words (`say` translates). Returns [] when it is fine. */
export function problems(e, people = [], say = english) {
  const out = [], ids = new Set(people.map((p) => p.id)), total = cents(e.amount);
  if (!(total > 0)) out.push(say("errAmount"));
  if (e.currency !== undefined && !/^[A-Z]{3}$/.test(e.currency)) out.push(say("errCurrency"));
  const several = typeof e.paidBy === "object" && e.paidBy;
  if (!e.paidBy || (several && !Object.keys(several).length)) out.push(say("errWhoPaid"));
  else if (several) {
    const s = sum(Object.values(several).map(cents));
    if (s !== total) out.push(say("errPayers", { sum: fromCents(s), total: fromCents(total) }));
  }
  const who = e.split?.who || {}, values = Object.values(who);
  if (!values.length) out.push(say("errWho"));
  if ([...Object.keys(who), ...(typeof e.paidBy === "string" ? [e.paidBy] : Object.keys(several || {}))].some((id) => !ids.has(id))) out.push(say("errGone"));
  if (values.some((v) => Number(v) < 0)) out.push(say("errNegative"));
  if (e.split?.mode === "percent" && percentOff(values)) out.push(say("errPercent", { sum: +sum(values.map((v) => Number(v) || 0)).toFixed(2) }));
  if (e.split?.mode === "shares" && values.length && !(sum(values.map((v) => Number(v) || 0)) > 0)) out.push(say("errShares"));
  if (e.split?.mode === "exact") { const s = sum(values.map(cents)); if (s !== total) out.push(say("errExact", { sum: fromCents(s), total: fromCents(total) })); }
  return out;
}
