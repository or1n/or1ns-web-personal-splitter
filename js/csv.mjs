// The CSV export of one event.
import { cents, rateOf, unbalanced } from "./calc.mjs";

/** A quoted cell. Text that a spreadsheet would run as a formula gets a leading quote mark; numbers stay numbers. */
export function cell(v) {
  let s = String(v ?? "");
  if (typeof v === "string" && /^[=+@\t\r-]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function eventCsv(e, rates) {
  const person = (id) => e.people.find((p) => p.id === id)?.name || id;
  const rows = [["date", "what", "activity", "source", "paid by", "amount", "currency", "rate", "in " + e.currency, "split"]];
  for (const x of e.expenses) {
    const r = rateOf(x, rates, e.currency);
    rows.push([x.date, x.title, x.activity, e.sources.find((s) => s.id === x.source)?.name || "",
      typeof x.paidBy === "string" ? person(x.paidBy) : Object.keys(x.paidBy).map(person).join("+"), x.amount, x.currency, r ?? "",
      r == null || unbalanced(x) ? "" : (Math.round(cents(x.amount) * r) / 100).toFixed(2),
      x.split.mode + ": " + Object.entries(x.split.who).map(([id, v]) => person(id) + "=" + v).join(" ")]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
