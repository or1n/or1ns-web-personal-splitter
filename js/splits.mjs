// The list of saved splits: where each one stands (open, paid, archived) and which of them a view and a search show.

/** An archived split stays archived even when it is paid. */
export const statusOf = (e) => (e.closed ? "archived" : e.paidOn ? "paid" : "open");

/** The views of the list. "current" is everything that is not archived. */
export const VIEWS = ["current", "open", "paid", "archived"];

/** The newest thing that happened in a split: its last expense, else the day it was made. */
export const lastDay = (e) => (e.expenses || []).reduce((day, x) => ((x.date || "") > day ? x.date : day), "") || String(e.created || "").slice(0, 10);

/** Newest first. The search looks at the split's name, its people and its expenses (also the Dutch wording). */
export function listSplits(events, { view = "current", q = "" } = {}) {
  const words = q.trim().toLowerCase();
  const found = (e) => !words || [e.name, ...(e.people || []).map((p) => p.name), ...(e.expenses || []).flatMap((x) => [x.title, x.titleNl, x.activity])]
    .some((text) => String(text || "").toLowerCase().includes(words));
  return events.filter((e) => (view === "current" ? !e.closed : statusOf(e) === view) && found(e)).sort((a, b) => lastDay(b).localeCompare(lastDay(a)));
}
