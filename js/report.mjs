// The PDF you can hand to the others: what was spent, who paid, everyone's share and who pays whom.
import { cents, fromCents, rateOf, unbalanced, balances, paidTotals, settle, shareTotals, byActivity, owed } from "./calc.mjs";
import { printReport } from "/shared/js/report-sheet.mjs";
import { t, locale as suiteLocale, forLang } from "./i18n.mjs";
import { inLanguage } from "./language.mjs";

const moneyIn = (locale) => (c, cur) => { try { return new Intl.NumberFormat(locale(), { style: "currency", currency: cur }).format(fromCents(c)); } catch { return fromCents(c).toFixed(2) + " " + cur; } };

/** One row per expense: what (with its note), who paid, amount as paid, amount in the settle currency and each person's share. Pure but for `money`. */
export function reportRows(event, rates, name, other, format = moneyIn(suiteLocale)) {
  const rows = [];
  for (const x of event.expenses) {
    const rate = rateOf(x, rates, event.currency);
    if (rate == null || unbalanced(x)) continue;
    const total = cents(x.amount) * rate, parts = owed(x), sum = Object.values(parts).reduce((a, b) => a + b, 0) || 1;
    const payers = typeof x.paidBy === "string" ? name(x.paidBy) : Object.keys(x.paidBy || {}).map(name).join(", ");
    const what = x.note ? { text: x.title, sub: x.note } : x.title;
    rows.push({
      activity: x.activity || other, total,
      cells: [what, payers, x.currency === event.currency ? "" : format(cents(x.amount), x.currency), format(Math.round(total), event.currency),
        ...event.people.map((p) => (parts[p.id] ? format(Math.round((total * parts[p.id]) / sum), event.currency) : "-"))],
    });
  }
  return rows;
}

export function printEvent(original, rates) {
  const { t: tl, locale } = original.lang ? forLang(original.lang) : { t, locale: suiteLocale };
  const money = moneyIn(locale), event = inLanguage(original, original.lang);
  const cur = event.currency, other = tl("other"), name = (id) => event.people.find((p) => p.id === id)?.name || "?";
  const { net } = balances(event, rates, cur), paidTot = paidTotals(event, rates, cur), shares = shareTotals(event, rates, cur), acts = byActivity(event, rates, cur, other);
  const total = Object.values(acts).reduce((a, b) => a + b, 0), tx = settle(net);
  const rows = reportRows(event, rates, name, other, money), groups = Object.entries(acts).sort((a, b) => b[1] - a[1]);
  const foreign = [...new Set(event.expenses.map((x) => x.currency))].filter((c) => c !== cur && rates?.[c]);
  const head = [tl("what"), tl("paidBy"), tl("asPaid"), tl("amountIn", { currency: cur }), ...event.people.map((p) => p.name)], num = [2, 3, ...event.people.map((_, i) => i + 4)];
  const percent = (v) => new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 1 }).format(total ? v / total : 0);
  printReport({
    file: event.name, title: event.name, subtitle: event.people.map((p) => p.name).join(" · "), meta: new Intl.DateTimeFormat(locale(), { dateStyle: "long" }).format(new Date()),
    calloutFirst: true, callout: tx.length ? tx.map((s) => `${name(s.from)} ${tl("pays")} ${name(s.to)} ${money(s.cents, cur)}`).join("  ·  ") : tl("allSettled"),
    stats: [{ label: tl("total"), value: money(total, cur), tone: "accent" }, ...event.people.map((p) => ({ label: tl("shareOf", { name: p.name }), value: money(shares[p.id] || 0, cur) }))],
    sections: [
      { title: tl("perPerson"), full: true, table: { head: [tl("person"), tl("paid"), tl("theirShare"), tl("balance")], num: [1, 2, 3],
        rows: event.people.map((p) => [p.name, money(paidTot[p.id] || 0, cur), money(shares[p.id] || 0, cur), { text: money(net[p.id] || 0, cur), tone: (net[p.id] || 0) < 0 ? "bad" : "good" }]),
        foot: [tl("total"), money(total, cur), money(total, cur), ""] } },
      { title: tl("byActivity"), full: true, bars: groups.map(([label, value]) => ({ label, value, text: `${money(value, cur)} · ${percent(value)}` })) },
      { title: tl("allExpenses"), pageBreak: true, table: { head, num,
        rows: groups.flatMap(([activity, sum]) => [{ group: activity, value: money(sum, cur) }, ...rows.filter((r) => r.activity === activity).map((r) => r.cells)]),
        foot: [tl("total"), "", "", money(total, cur), ...event.people.map((p) => money(shares[p.id] || 0, cur))] } },
    ],
    footer: [foreign.length ? tl("ratesUsed", { rates: foreign.map((c) => `1 ${cur} = ${(1 / Number(rates[c]?.rate ?? rates[c])).toLocaleString(locale(), { maximumFractionDigits: 2 })} ${c}`).join(", ") }) : "", tl("roundedAtEnd")].filter(Boolean).join(". "),
  });
}
