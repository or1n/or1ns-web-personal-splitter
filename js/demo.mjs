// An example data file for a made-up trip, so the app can be looked at and photographed without anyone's real expenses.
// The server writes it once as the profile "jane-doe". Names, places and amounts are invented.
export function demoState() {
  const people = [{ id: "p-jane", name: "Jane" }, { id: "p-sam", name: "Sam" }, { id: "p-alex", name: "Alex" }];
  const all = (mode = "equal") => ({ mode, who: Object.fromEntries(people.map((p) => [p.id, 1])) });
  const x = (id, title, date, activity, amount, paidBy, split = all(), extra = {}) => ({ id, title, date, activity, source: "", amount, currency: "EUR", rate: null, note: "", paidBy, split, ...extra });
  return {
    v: 1, base: "EUR", rates: {},
    events: [{
      id: "e-trip", name: "Weekend in the mountains", currency: "EUR", created: "2026-12-01T10:00:00.000Z", closed: false, people, sources: [], rates: {},
      expenses: [
        x("x1", "Cabin for two nights", "2026-12-04", "Stay", 360, "p-jane"),
        x("x2", "Groceries", "2026-12-04", "Food", 84.5, "p-sam"),
        x("x3", "Fuel", "2026-12-04", "Travel", 62, "p-alex"),
        x("x4", "Ski passes", "2026-12-05", "Activities", 195, "p-jane", { mode: "equal", who: { "p-jane": 1, "p-sam": 1, "p-alex": 1 } }),
        x("x5", "Dinner at the lodge", "2026-12-05", "Food", 118.4, "p-sam"),
        x("x6", "Sledge rental", "2026-12-06", "Activities", 40, "p-alex", { mode: "equal", who: { "p-sam": 1, "p-alex": 1 } }),
        x("x7", "Coffee and cake", "2026-12-06", "Food", 23.8, "p-jane", { mode: "shares", who: { "p-jane": 1, "p-sam": 2, "p-alex": 1 } }),
      ],
    }],
  };
}
