import { test } from "node:test";
import assert from "node:assert/strict";
import { inLanguage } from "../js/language.mjs";

const event = { sources: [{ id: "c", name: "Cash", nameNl: "Contant" }], expenses: [{ id: "1", title: "Large bag", titleNl: "Grote tas", note: "Free", activity: "Souvenirs" }] };

test("Dutch shows the Dutch wording and falls back to the original", () => {
  const nl = inLanguage(event, "nl");
  assert.equal(nl.expenses[0].title, "Grote tas");
  assert.equal(nl.expenses[0].note, "Free");
  assert.equal(nl.sources[0].name, "Contant");
});

test("English and the stored event stay exactly as typed", () => {
  assert.equal(inLanguage(event, "en"), event);
  inLanguage(event, "nl");
  assert.equal(event.expenses[0].title, "Large bag");
});

test("saving keeps the trip language and the Dutch wording", async () => {
  const { clean } = await import("../lib/store.mjs");
  const e = { id: "t", name: "Trip", currency: "EUR", lang: "nl", people: [], sources: [{ id: "c", name: "Cash", nameNl: "Contant" }],
    expenses: [{ id: "1", title: "Bag", titleNl: "Tas", activity: "Souvenirs", activityNl: "Souvenirs", amount: 1, currency: "EUR", paidBy: "p", split: { mode: "equal", who: {} } }] };
  const [saved] = clean({ events: [e] }).events;
  assert.deepEqual([saved.lang, saved.sources[0].nameNl, saved.expenses[0].titleNl, saved.expenses[0].activityNl], ["nl", "Contant", "Tas", "Souvenirs"]);
  assert.equal("noteNl" in saved.expenses[0], false);
});
