import { test } from "node:test";
import assert from "node:assert/strict";
import { getRates } from "../lib/rates.mjs";

const reply = (rates) => ({ ok: true, json: async () => ({ rates, date: '2026-01-02' }) });

test("asks Frankfurter once per currency with only the codes, and returns the rate into the settle currency", async () => {
  const asked = [];
  const { rates } = await getRates({ to: "EUR", from: "USD,GBP,EUR" }, async (url) => { asked.push(String(url)); return reply({ EUR: asked.length }); });
  assert.deepEqual(asked, ["https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR", "https://api.frankfurter.dev/v1/latest?base=GBP&symbols=EUR"]);
  assert.deepEqual(rates, { USD: 1, GBP: 2 });
});

test("refuses anything that is not a three letter currency code, before any request", async () => {
  for (const q of [{ to: "eur", from: "USD" }, { to: "EUR", from: "USD&x=1" }, { to: "EUR", from: "" }, { to: "EUR", from: Array(31).fill("USD").map((c, i) => "A" + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26))).join(",") }]) {
    await assert.rejects(getRates(q, async () => assert.fail("must not fetch")), { status: 400 });
  }
});

test("a failing rate service is a 502, not a made-up rate", async () => {
  await assert.rejects(getRates({ to: "EUR", from: "USD" }, async () => ({ ok: false, status: 500 })), { status: 502 });
  await assert.rejects(getRates({ to: "EUR", from: "USD" }, async () => { throw new Error("offline"); }), { status: 502 });
});

test("a currency the ECB does not publish is skipped and named, the others are returned", async () => {
  const got = await getRates({ to: "EUR", from: "VND,USD" }, async (url) => (String(url).includes("base=VND") ? { ok: false, status: 404 } : reply({ EUR: 2 })));
  assert.deepEqual(got, { rates: { USD: 2 }, dates: { USD: "2026-01-02" }, unsupported: ["VND"] });
});
