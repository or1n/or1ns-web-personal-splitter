// The PDF you can hand to the others: what was spent, who paid, everyone's share and who pays whom.
import { cents, fromCents, rateOf, unbalanced, balances, paidTotals, settle, shareTotals, byActivity, owed } from "./calc.mjs";
import { printReport } from "/shared/js/report-sheet.mjs";
import { t as tl, locale } from "./i18n.mjs";

const money = (c, cur) => { try { return new Intl.NumberFormat(locale(), { style: "currency", currency: cur }).format(fromCents(c)); } catch { return fromCents(c).toFixed(2) + " " + cur; } };

/** One row per expense: what, who paid, amount as paid, amount in the settle currency and each person's share. Pure but for `money`. */
export function reportRows(event, rates, name, other, format = money) {
  const rows = [];
  for (const x of event.expenses) {
    const rate = rateOf(x, rates, event.currency);
    if (rate == null || unbalanced(x)) continue;
    const total = Math.round(cents(x.amount) * rate), parts = owed(x), sum = Object.values(parts).reduce((a, b) => a + b, 0) || 1;
    const payers = typeof x.paidBy === "string" ? name(x.paidBy) : Object.keys(x.paidBy || {}).map(name).join(", ");
    rows.push({
      activity: x.activity || other, total,
      cells: [x.title, payers, x.currency === event.currency ? "" : format(cents(x.amount), x.currency), format(total, event.currency),
        ...event.people.map((p) => (parts[p.id] ? format(Math.round((total * parts[p.id]) / sum), event.currency) : "-"))],
    });
  }
  return rows;
}

export function printEvent(event, rates) {
  const cur = event.currency, other = tl("other"), name = (id) => event.people.find((p) => p.id === id)?.name || "?";
  const { net } = balances(event, rates, cur), paidTot = paidTotals(event, rates, cur), shares = shareTotals(event, rates, cur), acts = byActivity(event, rates, cur, other);
  const total = Object.values(acts).reduce((a, b) => a + b, 0), tx = settle(net);
  const rows = reportRows(event, rates, name, other), groups = Object.entries(acts).sort((a, b) => b[1] - a[1]);
  const foreign = [...new Set(event.expenses.map((x) => x.currency))].filter((c) => c !== cur && rates?.[c]);
  const head = [tl("what"), tl("paidBy"), tl("asPaid"), tl("amountIn", { currency: cur }), ...event.people.map((p) => p.name)], num = [2, 3, ...event.people.map((_, i) => i + 4)];
  printReport({
    file: event.name, title: event.name, subtitle: event.people.map((p) => p.name).join(" · "), meta: new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(new Date()),
    stats: [{ label: tl("total"), value: money(total, cur), tone: "accent" }, ...event.people.map((p) => ({ label: tl("shareOf", { name: p.name }), value: money(shares[p.id] || 0, cur) }))],
    callout: tx.length ? tx.map((s) => `${name(s.from)} ${tl("pays")} ${name(s.to)} ${money(s.cents, cur)}`).join("  ·  ") : tl("allSettled"),
    sections: [
      { title: tl("whoOwesWhat"), table: { head: [tl("person"), tl("paid"), tl("theirShare"), tl("balance")], rows: event.people.map((p) => [p.name, money(paidTot[p.id] || 0, cur), money(shares[p.id] || 0, cur), money(net[p.id] || 0, cur)]), num: [1, 2, 3] } },
      { title: tl("byActivity"), bars: groups.map(([label, value]) => ({ label, value, text: money(value, cur) })) },
      ...groups.map(([activity, sum]) => ({ title: `${activity} · ${money(sum, cur)}`, full: true, table: { head, rows: rows.filter((r) => r.activity === activity).map((r) => r.cells), num } })),
    ],
    footer: foreign.length ? tl("ratesUsed", { rates: foreign.map((c) => `1 ${cur} = ${(1 / Number(rates[c]?.rate ?? rates[c])).toLocaleString(locale(), { maximumFractionDigits: 2 })} ${c}`).join(", ") }) : "",
  });
}
