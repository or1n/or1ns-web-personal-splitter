// Splitter: the page. State lives in one JSON file via the local server; all maths is in calc.mjs.
import { cents, fromCents, owed, paid, rateOf, balances, settle, shareTotals, byActivity, problems, convertCents } from "./calc.mjs";
import { html, draw, fresh, sty } from "/shared/js/view.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { startLoad } from "/shared/js/loader.mjs";
import { showPageError } from "/shared/js/data-states.mjs";
import { toast, initFeedback } from "/shared/js/feedback.mjs";
import { t as tl, locale } from "./i18n.mjs";

/** @param {string} s @param {ParentNode} [r] @returns {any} */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);
const HDR = { "Content-Type": "application/json", "x-splitter-app": "1" };
const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "TRY", "THB", "IDR", "MXN", "BRL", "ZAR", "CNY", "HKD", "KRW", "NZD", "SGD", "MYR", "PHP", "INR", "VND", "AED", "MAD"];
const money = (c, cur) => { try { return new Intl.NumberFormat(locale(), { style: "currency", currency: cur }).format(fromCents(c)); } catch { return fromCents(c).toFixed(2) + " " + cur; } };

let S = { base: "EUR", rates: {}, events: [], saved: null };
let cur = null, edit = null, timer = 0, msg = "";
const ev = () => S.events.find((e) => e.id === cur) || null;
const status = (t) => { const el = $("#status"); if (el) el.textContent = t; };

// Profiles: one set of events per profile (splitter.json is "main"; the rest sit in profiles/<name>/).
const profile = new URLSearchParams(location.search).get("profile") || await fetch("/api/profiles").then((r) => r.json()).then((j) => j.default || "main").catch(() => "main");
const Q = "?profile=" + encodeURIComponent(profile);
const goProfile = (name) => { const u = new URL(location.href); u.searchParams.set("profile", name); location.href = u.href; };
async function drawProfiles() {
  const pick = /** @type {HTMLSelectElement} */ ($("#profile-pick"));
  try { const names = (await (await fetch("/api/profiles")).json()).profiles; fresh(html`${names.map((n) => html`<option value=${n} ?selected=${n === profile}>${n}</option>`)}`, pick); } catch { /* the picker stays empty */ }
  pick.addEventListener("change", () => goProfile(pick.value));
  $("#profile-new").addEventListener("click", async () => {
    const name = await ask({ title: tl("newProfile"), text: tl("aProfileHasItsOwn"), input: { label: tl("name"), value: "", placeholder: "for example jane-doe" } });
    if (!name) return;
    const r = await fetch("/api/profiles", { method: "POST", headers: HDR, body: JSON.stringify({ name: String(name) }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) goProfile(j.name); else toast(j.error || "Could not make the profile", { tone: "warn" });
  });
}

async function load() {
  S = await (await fetch("/api/state" + Q, { cache: "no-store" })).json();
  S.events ||= []; cur = (localStorage.getItem("splitter.event") ?? localStorage.getItem("reiskas.event")) || S.events[0]?.id || null;
  if (!ev()) cur = S.events[0]?.id || null;
  render();
}
function save() {
  status(tl("saving")); clearTimeout(timer);
  timer = /** @type {any} */ (setTimeout)(async () => {
    try {
      const r = await fetch("/api/state" + Q, { method: "POST", headers: HDR, body: JSON.stringify({ ...S, base_saved: S.saved }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      S.saved = j.saved; status("Saved " + new Date().toLocaleTimeString(locale()));
    } catch (e) { status("Not saved: " + e.message); if (/another tab/.test(e.message)) load(); }
  }, 400);
}
const effRates = (e) => Object.fromEntries(Object.entries(e.rates || {}).map(([k, v]) => [k, v.rate]));

function render() {
  const e = ev(), app = $("#app");
  const top = html`<section class="ui-card ui-card--pad"><div class="cluster cluster--end">
    <label class="field">${tl("eventOrTrip")} <select id="ev-sel">${S.events.length ? S.events.map((x) => html`<option value=${x.id} ?selected=${x.id === cur}>${x.name}</option>`) : html`<option>${tl("noneYet")}</option>`}</select></label>
    <button class="btn" id="ev-new" type="button">${tl("newEvent")}</button>
    ${e ? html`<button class="btn btn--ghost" id="ev-del" type="button">${tl("deleteEvent")}</button><button class="btn btn--ghost" id="ev-csv" type="button">${tl("exportCsv")}</button>` : ""}
  </div></section>`;
  if (!e) { fresh(html`${top}<section class="ui-card ui-card--pad"><p>${tl("makeAnEventAHoliday")}</p></section>`, app); bindTop(); return; }
  const rates = effRates(e), { net, missing } = balances(e, rates, e.currency), tx = settle(net), shares = shareTotals(e, rates, e.currency), acts = byActivity(e, rates, e.currency);
  const person = (id) => e.people.find((p) => p.id === id)?.name || "?";
  const paidTot = Object.fromEntries(e.people.map((p) => [p.id, 0]));
  for (const x of e.expenses) { const r = rateOf(x, rates, e.currency); if (r == null) continue; for (const [id, c] of Object.entries(paid(x))) paidTot[id] = (paidTot[id] || 0) + Math.round(c * r); }
  const total = Object.values(acts).reduce((t, v) => t + v, 0);
  const usedCur = [...new Set(e.expenses.map((x) => x.currency).filter((c) => c !== e.currency))];
  const sorted = [...e.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const actRows = Object.entries(acts).sort((a, b) => b[1] - a[1]);
  fresh(html`${top}
  <div class="grid2">
    <section class="ui-card ui-card--pad"><h2>${tl("people")}</h2>
      <div class="cluster cluster--end">${e.people.map((p) => html`<span class="chip chip--pill chip--tag">${p.name}<button type="button" data-rm-person=${p.id} aria-label=${"Remove " + p.name}>×</button></span>`)}</div>
      <form id="f-person" class="cluster cluster--end"><label class="field">${tl("addAPerson")} <input id="p-name" maxlength="40" required></label><button class="btn" type="submit">${tl("add")}</button></form>
      <h2>${tl("sources")}</h2><p class="small muted">${tl("whereTheMoneyCameFrom")}</p>
      <div class="cluster cluster--end">${e.sources.map((s) => html`<span class="chip chip--pill chip--tag">${s.name}<button type="button" data-rm-source=${s.id} aria-label=${"Remove " + s.name}>×</button></span>`)}</div>
      <form id="f-source" class="cluster cluster--end"><label class="field">${tl("addASource")} <input id="s-name" maxlength="40" required></label><button class="btn" type="submit">${tl("add")}</button></form>
    </section>
    <section class="ui-card ui-card--pad"><h2>${tl("currencyAndExchangeRates")}</h2>
      <label class="field">${tl("settleIn")} <input id="e-cur" list="cur-list" .value=${e.currency} maxlength="3" ${sty("width:6rem;text-transform:uppercase")}></label>
      <datalist id="cur-list">${CURRENCIES.map((c) => html`<option>${c}</option>`)}</datalist>
      <p class="small muted">${tl("n1UnitOfTheCurrency")} ${e.currency}${tl("typeYourOwnRateWhat")}</p>
      <div class="table-wrap"><table><thead><tr><th>${tl("currency")}</th><th class="num">${tl("rate")}</th><th></th></tr></thead><tbody>
        ${usedCur.length ? usedCur.map((c) => html`<tr><td>${c}</td><td class="num"><input data-rate=${c} type="number" step="any" min="0" ${sty("width:8rem")} .value=${String(e.rates?.[c]?.rate ?? "")} placeholder="not set"></td><td>${e.rates?.[c]?.manual ? html`<span class="chip chip--pill chip--tag">${tl("myRate2")}</span>` : e.rates?.[c] ? html`<span class="chip chip--pill chip--tag">ECB</span>` : html`<span class="neg small">${tl("needed")}</span>`}</td></tr>`) : html`<tr><td colspan="3" class="muted">${tl("everyExpenseIsIn")} ${e.currency}.</td></tr>`}
      </tbody></table></div>
      ${usedCur.length ? html`<button class="btn btn--ghost" id="rates-get" type="button" title="${tl("asksApiFrankfurterAppEuropean")}">${tl("getTodaySRates")}</button>` : ""}
      ${missing.length ? html`<p class="msg msg--bad">${missing.length} ${tl("expenseSHaveNoRate")}</p>` : ""}
    </section>
  </div>
  <section class="ui-card ui-card--pad"><h2>${edit ? tl("changeTheExpense") : tl("addAnExpense")}</h2>${formView(e)}<p class=${"msg " + (msg ? "msg--bad" : "")} id="f-msg" role="alert">${msg}</p></section>
  <section class="ui-card ui-card--pad"><h2>${tl("expenses")} <span class="muted small">${e.expenses.length} · ${money(total, e.currency)}</span></h2><div class="table-wrap"><table><thead><tr><th>${tl("date")}</th><th>${tl("what")}</th><th>${tl("activity")}</th><th>${tl("source")}</th><th>${tl("paidBy")}</th><th class="num">${tl("amount")}</th><th class="num">In ${e.currency}</th><th></th></tr></thead><tbody>
    ${sorted.length ? sorted.map((x) => { const r = rateOf(x, rates, e.currency); return html`<tr><td>${x.date}</td><td>${x.title}</td><td>${x.activity}</td><td>${e.sources.find((s) => s.id === x.source)?.name || ""}</td><td>${typeof x.paidBy === "string" ? person(x.paidBy) : Object.keys(x.paidBy).map(person).join(", ")}</td><td class="num">${money(cents(x.amount), x.currency)}</td><td class="num">${r == null ? html`<span class="neg">${tl("noRate")}</span>` : money(Math.round(cents(x.amount) * r), e.currency)}</td><td><button class="btn btn--ghost btn--sm" data-edit=${x.id} type="button">${tl("edit")}</button> <button class="btn btn--ghost btn--sm" data-del=${x.id} type="button">${tl("delete")}</button></td></tr>`; }) : html`<tr><td colspan="8" class="muted">${tl("noExpensesYet")}</td></tr>`}
  </tbody></table></div></section>
  <div class="grid2">
    <section class="ui-card ui-card--pad"><h2>${tl("whoOwesWhat")}</h2><div class="table-wrap"><table><thead><tr><th>${tl("person")}</th><th class="num">${tl("paid")}</th><th class="num">${tl("theirShare")}</th><th class="num">${tl("balance")}</th></tr></thead><tbody>
      ${e.people.map((p) => html`<tr><td>${p.name}</td><td class="num">${money(paidTot[p.id] || 0, e.currency)}</td><td class="num">${money(shares[p.id] || 0, e.currency)}</td><td class=${"num " + ((net[p.id] || 0) >= 0 ? "pos" : "neg")}>${money(net[p.id] || 0, e.currency)}</td></tr>`)}
    </tbody></table></div></section>
    <section class="ui-card ui-card--pad"><h2>${tl("settleUp")}</h2>${tx.length ? html`<ul>${tx.map((t) => html`<li><strong>${person(t.from)}</strong> ${tl("pays")} <strong>${person(t.to)}</strong> ${money(t.cents, e.currency)}</li>`)}</ul><p class="small muted">${tx.length} ${tl("paymentSSettleEverything")}</p>` : html`<p class="muted">${tl("everyoneIsEven")}</p>`}
      <div class="cluster cluster--end"><label class="field">${tl("showInAnotherCurrency")} <input id="x-cur" list="cur-list" maxlength="3" ${sty("width:6rem;text-transform:uppercase")} placeholder="USD"></label><label class="field">1 ${e.currency} = <input id="x-rate" type="number" step="any" min="0" ${sty("width:8rem")}></label></div><div id="x-out" class="small"></div></section>
  </div>
  <section class="ui-card ui-card--pad"><h2>${tl("byActivity")}</h2><div class="table-wrap"><table><thead><tr><th>${tl("activity")}</th><th class="num">${tl("total")}</th><th class="num">${tl("share")}</th></tr></thead><tbody>${actRows.length ? actRows.map(([k, v]) => html`<tr><td>${k}</td><td class="num">${money(v, e.currency)}</td><td class="num">${total ? Math.round((v / total) * 100) : 0}%</td></tr>`) : html`<tr><td colspan="3" class="muted">${tl("nothingYet")}</td></tr>`}</tbody></table></div></section>`, app);
  bindTop(); bindEvent(e);
}

function formView(e) {
  const x = edit ? e.expenses.find((y) => y.id === edit) : null;
  const who = x?.split?.who || Object.fromEntries(e.people.map((p) => [p.id, 1]));
  const mode = x?.split?.mode || "equal";
  const payers = typeof x?.paidBy === "object" ? x.paidBy : null;
  return html`<form id="f-exp">
    <div class="cluster cluster--end">
      <label class="field">${tl("what")} <input name="title" required maxlength="120" .value=${x?.title || ""}></label>
      <label class="field">${tl("date")} <input name="date" type="date" .value=${x?.date || new Date().toISOString().slice(0, 10)}></label>
      <label class="field">${tl("activity")} <input name="activity" list="act-list" maxlength="60" .value=${x?.activity || ""} placeholder="${tl("dinnerHotelDay3")}"></label>
      <datalist id="act-list">${[...new Set(e.expenses.map((y) => y.activity).filter(Boolean))].map((a) => html`<option>${a}</option>`)}</datalist>
      <label class="field">${tl("amount")} <input name="amount" type="number" step="0.01" min="0" required ${sty("width:8rem")} .value=${String(x?.amount ?? "")}></label>
      <label class="field">${tl("currency")} <input name="currency" list="cur-list" maxlength="3" required ${sty("width:5rem;text-transform:uppercase")} .value=${x?.currency || e.currency}></label>
      <label class="field" title="${tl("leaveEmptyToUseThe")}">${tl("myRate")} <input name="rate" type="number" step="any" min="0" ${sty("width:7rem")} .value=${String(x?.rate ?? "")}></label>
      <label class="field">${tl("source")} <select name="source"><option value="">—</option>${e.sources.map((s) => html`<option value=${s.id} ?selected=${x?.source === s.id}>${s.name}</option>`)}</select></label>
    </div>
    <div class="cluster cluster--end"><label class="field">${tl("paidBy")} <select name="paidBy"><option value="">${tl("choose")}</option>${e.people.map((p) => html`<option value=${p.id} ?selected=${x?.paidBy === p.id}>${p.name}</option>`)}<option value="*" ?selected=${!!payers}>${tl("severalPeople")}</option></select></label>
      <div id="payers" ?hidden=${!payers}>${e.people.map((p) => html`<label class="field">${p.name} ${tl("paid2")} <input data-payer=${p.id} type="number" step="0.01" min="0" ${sty("width:7rem")} .value=${String(payers?.[p.id] ?? "")}></label>`)}</div>
      <label class="field">${tl("split")} <select name="mode">${[["equal", tl("equally")], ["percent", tl("byPercentage")], ["shares", tl("byShares")], ["exact", tl("exactAmounts")]].map(([k, l]) => html`<option value=${k} ?selected=${mode === k}>${l}</option>`)}</select></label></div>
    <div class="people-grid" id="who"><strong>In</strong><strong>${tl("person")}</strong><strong id="who-h">${mode === "percent" ? "%" : mode === "shares" ? tl("shares") : mode === "exact" ? tl("amount") : ""}</strong>
      ${e.people.map((p) => html`<input type="checkbox" aria-label=${p.name} data-in=${p.id} ?checked=${p.id in who}><span>${p.name}</span><input data-val=${p.id} aria-label=${p.name + " amount"} type="number" step="any" min="0" .value=${String(who[p.id] ?? "")} ?hidden=${mode === "equal"}>`)}</div>
    <div class="cluster cluster--end"><button class="btn" type="submit">${edit ? tl("saveChanges") : tl("addExpense")}</button>${edit ? html`<button class="btn btn--ghost" id="f-cancel" type="button">${tl("cancel")}</button>` : ""}</div></form>`;
}

function bindTop() {
  $("#ev-sel")?.addEventListener("change", (x) => { cur = /** @type {any} */ (x.target).value; localStorage.setItem("splitter.event", cur); edit = null; msg = ""; render(); });
  $("#ev-new")?.addEventListener("click", () => {
    const name = prompt(tl("nameOfTheEventOr")); if (!name) return;
    const c = (prompt(tl("currencyToSettleIn"), S.base || "EUR") || "EUR").toUpperCase().slice(0, 3);
    const e = { id: uid(), name, currency: c, created: new Date().toISOString(), closed: false, people: [], sources: [{ id: uid(), name: tl("cash") }, { id: uid(), name: tl("card") }], rates: {}, expenses: [] };
    S.events.unshift(e); S.base = c; cur = e.id; localStorage.setItem("splitter.event", cur); save(); render();
  });
  $("#ev-del")?.addEventListener("click", () => { const e = ev(); if (e && confirm(`Delete "${e.name}" and all its expenses? This cannot be undone.`)) { S.events = S.events.filter((x) => x.id !== e.id); cur = S.events[0]?.id || null; save(); render(); } });
  $("#ev-csv")?.addEventListener("click", () => {
    const e = ev(), rates = effRates(e), q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const person = (id) => e.people.find((p) => p.id === id)?.name || id;
    const rows = [["date", "what", "activity", "source", "paid by", "amount", "currency", "rate", "in " + e.currency, "split"]].concat(e.expenses.map((x) => { const r = rateOf(x, rates, e.currency); return [x.date, x.title, x.activity, e.sources.find((s) => s.id === x.source)?.name || "", typeof x.paidBy === "string" ? person(x.paidBy) : Object.keys(x.paidBy).map(person).join("+"), x.amount, x.currency, r ?? "", r == null ? "" : (x.amount * r).toFixed(2), x.split.mode + ": " + Object.entries(x.split.who).map(([id, v]) => person(id) + "=" + v).join(" ")]; }));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv" })); a.download = e.name.replace(/[^\w-]+/g, "_") + ".csv"; a.click();
  });
}

function bindEvent(e) {
  const touch = () => { save(); render(); };
  $("#f-person").onsubmit = (x) => { x.preventDefault(); const n = $("#p-name").value.trim(); if (n) { e.people.push({ id: uid(), name: n }); touch(); } };
  $("#f-source").onsubmit = (x) => { x.preventDefault(); const n = $("#s-name").value.trim(); if (n) { e.sources.push({ id: uid(), name: n }); touch(); } };
  document.querySelectorAll("[data-rm-person]").forEach((b) => /** @type {any} */ (b).onclick = () => { const id = /** @type {any} */ (b).dataset.rmPerson; if (e.expenses.some((x) => id in (x.split.who || {}) || x.paidBy === id || id in (typeof x.paidBy === "object" ? x.paidBy : {}))) { alert(tl("thisPersonIsInExpenses")); return; } e.people = e.people.filter((p) => p.id !== id); touch(); });
  document.querySelectorAll("[data-rm-source]").forEach((b) => /** @type {any} */ (b).onclick = () => { e.sources = e.sources.filter((s) => s.id !== /** @type {any} */ (b).dataset.rmSource); touch(); });
  $("#e-cur").onchange = (x) => { const c = /** @type {any} */ (x.target).value.toUpperCase().slice(0, 3); if (/^[A-Z]{3}$/.test(c)) { e.currency = c; S.base = c; e.rates = {}; touch(); } };
  document.querySelectorAll("[data-rate]").forEach((i) => /** @type {any} */ (i).onchange = () => { const v = Number(/** @type {any} */ (i).value); if (v > 0) e.rates[/** @type {any} */ (i).dataset.rate] = { rate: v, manual: true }; else delete e.rates[/** @type {any} */ (i).dataset.rate]; touch(); });
  $("#rates-get")?.addEventListener("click", async () => {
    const need = [...new Set(e.expenses.map((x) => x.currency).filter((c) => c !== e.currency))];
    try {
      if (need.length) {
        const r = await fetch(`/api/rates?to=${e.currency}&from=${need.join(",")}`), j = await r.json();
        if (!r.ok) throw new Error(j.error);
        for (const [c, rate] of Object.entries(j.rates)) if (!e.rates[c]?.manual) e.rates[c] = { rate, manual: false };
      }
      touch();
    } catch { status(tl("couldNotGetRatesType")); }
  });
  const f = $("#f-exp"), recount = () => { const m = f.mode.value; $("#who-h").textContent = m === "percent" ? "%" : m === "shares" ? tl("shares") : m === "exact" ? tl("amount") : ""; f.querySelectorAll("[data-val]").forEach((i) => { i.hidden = m === "equal"; }); };
  f.mode.onchange = recount;
  f.paidBy.onchange = () => { $("#payers").hidden = f.paidBy.value !== "*"; };
  f.onsubmit = (x) => {
    x.preventDefault();
    const who = {}; f.querySelectorAll("[data-in]").forEach((c) => { if (c.checked) { const v = f.querySelector(`[data-val="${c.dataset.in}"]`).value; who[c.dataset.in] = f.mode.value === "equal" ? 1 : Number(v) || 0; } });
    let paidBy = f.paidBy.value;
    if (paidBy === "*") { paidBy = {}; f.querySelectorAll("[data-payer]").forEach((i) => { if (Number(i.value) > 0) paidBy[i.dataset.payer] = Number(i.value); }); }
    const exp = { id: edit || uid(), title: f.title.value.trim(), date: f.date.value, activity: f.activity.value.trim(), source: f.source.value, amount: Number(f.amount.value), currency: f.currency.value.toUpperCase().slice(0, 3), rate: Number(f.rate.value) > 0 ? Number(f.rate.value) : null, note: "", paidBy, split: { mode: f.mode.value, who } };
    const bad = problems(exp, e.people);
    if (bad.length) { msg = bad.join(" "); $("#f-msg").textContent = msg; $("#f-msg").className = "msg msg--bad"; return; }
    msg = ""; if (edit) e.expenses = e.expenses.map((y) => (y.id === edit ? exp : y)); else e.expenses.push(exp);
    if (exp.rate && exp.currency !== e.currency && !e.rates[exp.currency]) e.rates[exp.currency] = { rate: exp.rate, manual: true };
    edit = null; touch();
  };
  $("#f-cancel")?.addEventListener("click", () => { edit = null; msg = ""; render(); });
  document.querySelectorAll("[data-edit]").forEach((b) => /** @type {any} */ (b).onclick = () => { edit = /** @type {any} */ (b).dataset.edit; render(); $("#f-exp").scrollIntoView({ behavior: "smooth" }); });
  document.querySelectorAll("[data-del]").forEach((b) => /** @type {any} */ (b).onclick = () => { if (confirm(tl("deleteThisExpense"))) { e.expenses = e.expenses.filter((y) => y.id !== /** @type {any} */ (b).dataset.del); touch(); } });
  const conv = () => { const r = Number($("#x-rate").value), c = $("#x-cur").value.toUpperCase(); const { net } = balances(e, effRates(e), e.currency); const tx = settle(net); const person = (id) => e.people.find((p) => p.id === id)?.name; draw(r > 0 && c.length === 3 ? tx.map((t, i) => html`${i ? html`<br>` : ""}${person(t.from)} → ${person(t.to)}: ${money(convertCents(t.cents, r), c)}`) : "", $("#x-out")); };
  $("#x-rate").oninput = conv; $("#x-cur").oninput = conv;
}

initFeedback(); drawProfiles();
{ const ld = startLoad({ label: "Splitter" }); ld.step("Reading your events", 0, 1, "Server: reading your saved events");
  load().then(() => ld.done()).catch((e) => { ld.fail(e); status("Error: " + e.message); showPageError(e, { message: tl("couldNotLoadYourEvents") }); }); }
