// Splitter: the page. State lives in one JSON file via the local server; all maths is in calc.mjs.
import { cents, fromCents, rateOf, ownRate, unbalanced, balances, paidTotals, settle, shareTotals, byActivity, problems, convertCents, rebase, withRate, upsert } from "./calc.mjs";
import { createSaver, bindLeave, fitsKeepalive } from "/shared/js/saver.mjs";
import { eventCsv } from "./csv.mjs";
import { printEvent } from "./report.mjs";
import { html, draw, fresh, repeat, live, sty } from "/shared/js/view.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { startLoad } from "/shared/js/loader.mjs";
import { showPageError } from "/shared/js/data-states.mjs";
import { toast, initFeedback } from "/shared/js/feedback.mjs";
import { t, locale as suiteLocale, forLang } from "./i18n.mjs";
import { inLanguage, DUTCH_FIELDS } from "./language.mjs";
import { LANGUAGES } from "/shared/js/i18n.mjs";
import { segmented } from "/shared/js/segmented.mjs";
import { tileView } from "/shared/js/parts.mjs";
import { hubNames } from "/shared/js/hub-names.mjs";
import { statusOf, listSplits, lastDay, VIEWS } from "./splits.mjs";

/** @param {string} s @param {ParentNode} [r] @returns {any} */
const $ = (s, r = document) => r.querySelector(s);
// the open trip's own language wins over the suite's
const words = () => { const lang = ev()?.lang; return lang ? forLang(lang) : { t, locale: suiteLocale }; };
const tl = (key, params) => words().t(key, params);
const locale = () => words().locale();
const uid = () => Math.random().toString(36).slice(2, 10);
const HDR = { "Content-Type": "application/json", "x-splitter-app": "1" };
const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "TRY", "THB", "IDR", "MXN", "BRL", "ZAR", "CNY", "HKD", "KRW", "NZD", "SGD", "MYR", "PHP", "INR", "VND", "AED", "MAD"];
const money = (c, cur) => { try { return new Intl.NumberFormat(locale(), { style: "currency", currency: cur }).format(fromCents(c)); } catch { return fromCents(c).toFixed(2) + " " + cur; } };

let S = { base: "EUR", rates: {}, events: [], saved: null };
let cur = null, edit = null, msg = "", loaded = false, formKey = 0, rateNote = "", gettingRates = false;
const ev = () => S.events.find((e) => e.id === cur) || null;
let view = VIEWS.includes(localStorage.getItem("splitter.view")) ? localStorage.getItem("splitter.view") : "current", search = "";
const resetForm = () => { edit = null; msg = ""; formKey++; };
const pick = (id) => { cur = id; rateNote = ""; localStorage.setItem("splitter.event", id || ""); resetForm(); };
const code = (v) => { const c = String(v || "").trim().toUpperCase(); return /^[A-Z]{3}$/.test(c) ? c : null; };
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
    if (r.ok) goProfile(j.name); else toast(j.error || tl("couldNotMakeProfile"), { tone: "warn" });
  });
}

// A failed read is never used as data, and nothing is saved until a read worked.
async function load() {
  loaded = false;
  const res = await fetch("/api/state" + Q, { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.events)) throw new Error(data?.error || "HTTP " + res.status);
  S = data; loaded = true; resetForm();
  cur = (localStorage.getItem("splitter.event") ?? localStorage.getItem("reiskas.event")) || S.events[0]?.id || null;
  if (!ev()) cur = S.events[0]?.id || null;
  render();
}
const saver = createSaver({
  delay: 400,
  eager: true,   // an edit made while a save is on its way is sent right after it, with the new stamp
  async send({ leaving = false }) {
    const body = JSON.stringify({ ...S, base_saved: S.saved });
    // keepalive lets a save finish after the page is closed; browsers allow it for small bodies only
    const r = await fetch("/api/state" + Q, { method: "POST", headers: HDR, body, keepalive: leaving && fitsKeepalive(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || "HTTP " + r.status), { status: r.status });
    S.saved = j.saved;
  },
  onResult(result, { error, pending }) {
    if (result === "ok") { if (!pending) status("Saved " + new Date().toLocaleTimeString(locale())); return; }
    status("Not saved: " + error.message);
    if (result === "conflict") { toast(error.message, { tone: "warn" }); load().catch((x) => status("Error: " + x.message)); }
  },
});
function save() { if (!loaded) return; status(tl("saving")); saver.touch(); }
bindLeave({ leave: () => { saver.flush({ leaving: true }); }, risk: () => saver.unsaved, leaveWhenAsking: true });
const effRates = (e) => Object.fromEntries(Object.entries(e.rates || {}).map(([k, v]) => [k, v.rate]));

function render() {
  const e = ev(), app = $("#app");
  // a trip with its own language is left alone by the page-wide translation
  app.toggleAttribute("data-no-translate", !!e?.lang);
  const lang = e?.lang || (document.documentElement.lang === "nl" ? "nl" : "en"), v = e && inLanguage(e, e.lang);
  const top = html`<section class="ui-card ui-card--pad"><div class="cluster cluster--end">
    ${e ? html`<strong data-no-translate>${e.name}</strong> ${statusChip(e)}
      <button class="btn" id="ev-paid" type="button">${e.paidOn ? tl("notPaidYet") : tl("markPaid")}</button>
      <button class="btn btn--ghost" id="ev-arch" type="button">${e.closed ? tl("restore") : tl("archive")}</button>` : ""}
    ${e ? segmented({ label: tl("tripLanguage"), value: lang, options: LANGUAGES.map((l) => ({ value: l.code, title: l.name, text: l.name })), onChange: (next) => { e.lang = next; save(); render(); } }) : ""}
    ${e ? html`<button class="btn btn--ghost" id="ev-del" type="button">${tl("deleteEvent")}</button><button class="btn btn--ghost" id="ev-csv" type="button">${tl("exportCsv")}</button><button class="btn" id="ev-pdf" type="button">${tl("exportPdf")}</button>` : ""}
  </div></section>`;
  const example = profile === "jane-doe" ? html`<section class="ui-card ui-card--pad"><p>${tl("exampleProfile")} <button class="btn btn--sm" id="own" type="button">${tl("startMyOwn")}</button></p></section>` : "";
  const rows = listSplits(S.events, { view, q: search });
  const list = tile("splits", 1, html`${tl("yourSplits")} <span class="muted small">${S.events.length}</span>`, tl("splitsSub"), html`<div class="cluster cluster--end">
      ${segmented({ label: tl("showSplits"), value: view, options: VIEWS.map((id) => { const text = ({ current: tl("view_current"), open: tl("view_open"), paid: tl("view_paid"), archived: tl("view_archived") })[id]; return { value: id, text, title: text }; }), onChange: (next) => { view = next; localStorage.setItem("splitter.view", next); render(); } })}
      <label class="field">${tl("search")} <input id="ev-q" type="search" maxlength="60" .value=${live(search)} @input=${(x) => { search = x.target.value; render(); }}></label>
      <button class="btn" id="ev-new" type="button">${tl("newSplit")}</button>
    </div>
    <div class="table-wrap"><table class="ui-table"><thead><tr><th>${tl("eventOrTrip")}</th><th>${tl("date")}</th><th>${tl("people")}</th><th class="num">${tl("total")}</th><th>${tl("state")}</th><th></th></tr></thead><tbody>
      ${rows.length ? repeat(rows, (x) => x.id, (x) => html`<tr><td data-no-translate>${x.name}</td><td data-no-translate>${lastDay(x)}</td><td data-no-translate>${x.people.map((p) => p.name).join(", ")}</td><td class="num">${money(totalOf(x), x.currency)}</td><td>${statusChip(x)}</td><td>${x.id === cur ? html`<span class="muted small">${tl("shownBelow")}</span>` : html`<button class="btn btn--ghost btn--sm" type="button" @click=${() => { pick(x.id); render(); }}>${tl("open")}</button>`}</td></tr>`) : html`<tr><td colspan="6" class="muted">${tl("nothingYet")}</td></tr>`}
    </tbody></table></div>`);
  if (!e) { draw(html`${example}${list}${top}<section class="ui-card ui-card--pad"><p>${tl("makeAnEventAHoliday")}</p></section>`, app); bindTop(); return; }
  const rates = effRates(e), { net, missing, invalid } = balances(e, rates, e.currency), tx = settle(net), shares = shareTotals(e, rates, e.currency), acts = byActivity(v, rates, e.currency, tl("other"));
  const person = (id) => e.people.find((p) => p.id === id)?.name || "?";
  const paidTot = paidTotals(e, rates, e.currency);
  const total = Object.values(acts).reduce((t, v) => t + v, 0);
  const usedCur = [...new Set(e.expenses.map((x) => x.currency).filter((c) => c !== e.currency))];
  const sorted = [...v.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const actRows = Object.entries(acts).sort((a, b) => b[1] - a[1]);
  draw(html`${example}${list}${top}
  <div class="grid2">
    ${tile("people", 2, tl("people"), tl("peopleSub"), html`
      <div class="cluster cluster--end">${repeat(e.people, (p) => p.id, (p) => html`<span class="chip chip--pill chip--tag"><span data-no-translate>${p.name}</span><button type="button" data-rm-person=${p.id} aria-label=${tl("removeName", { name: p.name })}>×</button></span>`)}</div>
      <form id="f-person" class="cluster cluster--end"><label class="field">${tl("addAPerson")} <input id="p-name" maxlength="40" required></label><button class="btn" type="submit">${tl("add")}</button></form>
      <h3>${tl("sources")}</h3><p class="small muted">${tl("whereTheMoneyCameFrom")}</p>
      <div class="cluster cluster--end">${repeat(v.sources, (s) => s.id, (s) => html`<span class="chip chip--pill chip--tag"><span data-no-translate>${s.name}</span><button type="button" data-rm-source=${s.id} aria-label=${tl("removeName", { name: s.name })}>×</button></span>`)}</div>
      <form id="f-source" class="cluster cluster--end"><label class="field">${tl("addASource")} <input id="s-name" maxlength="40" required></label><button class="btn" type="submit">${tl("add")}</button></form>`)}
    ${tile("currency", 3, tl("currencyAndExchangeRates"), tl("currencySub"), html`
      <label class="field">${tl("settleIn")} <input id="e-cur" list="cur-list" .value=${live(e.currency)} maxlength="3" ${sty("width:6rem;text-transform:uppercase")}></label>
      <datalist id="cur-list">${CURRENCIES.map((c) => html`<option>${c}</option>`)}</datalist>
      <p class="small muted">${tl("n1UnitOfTheCurrency")} ${e.currency}${tl("typeYourOwnRateWhat")}</p>
      ${usedCur.length ? html`<div class="table-wrap"><table class="ui-table"><thead><tr><th>${tl("currency")}</th><th class="num">${tl("rate")}</th><th></th></tr></thead><tbody>
        ${repeat(usedCur, (c) => e.id + c, (c) => html`<tr><td>${c}</td><td class="num"><input data-rate=${c} aria-label=${c} type="number" step="any" min="0" ${sty("width:8rem")} .value=${live(String(e.rates?.[c]?.rate ?? ""))} placeholder="${tl("notSet")}"></td><td>${e.rates?.[c]?.manual ? html`<span class="chip chip--pill chip--tag">${tl("myRate2")}</span>` : e.rates?.[c] ? html`<span class="chip chip--pill chip--tag">ECB ${e.rates[c].date || ""}</span>` : html`<span class="neg small">${tl("needed")}</span>`}</td></tr>`)}
      </tbody></table></div>
      <button class="btn btn--ghost" id="rates-get" type="button" ?disabled=${gettingRates} aria-busy=${gettingRates ? "true" : "false"} title="${tl("asksApiFrankfurterAppEuropean")}">${gettingRates ? tl("gettingRates") : tl("getTodaySRates")}</button>` : html`<p class="muted">${tl("everyExpenseIsIn")} ${e.currency}.</p>`}
      <p class="small muted" role="status">${rateNote}</p>
      ${missing.length ? html`<p class="msg msg--bad">${missing.length} ${tl("expenseSHaveNoRate")}</p>` : ""}
      ${invalid.length ? html`<p class="msg msg--bad">${invalid.length} ${tl("expenseSUnbalanced")} <span data-no-translate>${invalid.map((x) => v.expenses.find((y) => y.id === x.id)?.title || x.title).join(", ")}</span></p>` : ""}`)}
  </div>
  ${tile("add", 4, edit ? tl("changeTheExpense") : tl("addAnExpense"), tl("expenseSub"), html`${repeat([formKey], (k) => k, () => formView(e))}<p class=${"msg " + (msg ? "msg--bad" : "")} id="f-msg" role="alert">${msg}</p>`)}
  ${tile("expenses", 5, html`${tl("expenses")} <span class="muted small">${e.expenses.length} · ${money(total, e.currency)}</span>`, tl("expensesSub", { cur: e.currency }), html`<div class="table-wrap"><table class="ui-table"><thead><tr><th>${tl("date")}</th><th>${tl("what")}</th><th>${tl("activity")}</th><th>${tl("source")}</th><th>${tl("paidBy")}</th><th class="num">${tl("amount")}</th><th class="num">${tl("inCurrency", { cur: e.currency })}</th><th></th></tr></thead><tbody>
    ${sorted.length ? repeat(sorted, (x) => x.id, (x) => { const r = rateOf(x, rates, e.currency); return html`<tr><td data-no-translate>${x.date}</td><td data-no-translate>${x.title}</td><td data-no-translate>${x.activity}</td><td data-no-translate>${v.sources.find((s) => s.id === x.source)?.name || ""}</td><td data-no-translate>${typeof x.paidBy === "string" ? person(x.paidBy) : Object.keys(x.paidBy).map(person).join(", ")}</td><td class="num">${money(cents(x.amount), x.currency)}</td><td class="num">${unbalanced(x) ? html`<span class="neg">${tl("doesNotAddUp")}</span>` : r == null ? html`<span class="neg">${tl("noRate")}</span>` : money(Math.round(cents(x.amount) * r), e.currency)}</td><td><button class="btn btn--ghost btn--sm" data-edit=${x.id} type="button">${tl("edit")}</button> <button class="btn btn--ghost btn--sm" data-del=${x.id} type="button">${tl("delete")}</button></td></tr>`; }) : html`<tr><td colspan="8" class="muted">${tl("noExpensesYet")}</td></tr>`}
  </tbody></table></div>`)}
  <div class="grid2">
    ${tile("owes", 6, tl("whoOwesWhat"), tl("owesSub"), html`<div class="table-wrap"><table class="ui-table"><thead><tr><th>${tl("person")}</th><th class="num">${tl("paid")}</th><th class="num">${tl("theirShare")}</th><th class="num">${tl("balance")}</th></tr></thead><tbody>
      ${e.people.map((p) => html`<tr><td data-no-translate>${p.name}</td><td class="num">${money(paidTot[p.id] || 0, e.currency)}</td><td class="num">${money(shares[p.id] || 0, e.currency)}</td><td class=${"num " + ((net[p.id] || 0) >= 0 ? "pos" : "neg")}>${money(net[p.id] || 0, e.currency)}</td></tr>`)}
    </tbody></table></div>`)}
    ${tile("settle", 7, tl("settleUp"), tl("settleSub"), html`${tx.length ? html`<ul>${tx.map((t) => html`<li><strong data-no-translate>${person(t.from)}</strong> ${tl("pays")} <strong data-no-translate>${person(t.to)}</strong> ${money(t.cents, e.currency)}</li>`)}</ul><p class="small muted">${tx.length} ${tl("paymentSSettleEverything")}</p><button class="btn btn--ghost btn--sm" type="button" @click=${() => copyPayments(e, tx, person)}>${tl("copyPayments")}</button>` : html`<p class="muted">${tl("everyoneIsEven")}</p>`}
      ${repeat([e.id + e.currency], (k) => k, () => html`<div class="cluster cluster--end"><label class="field">${tl("showInAnotherCurrency")} <input id="x-cur" list="cur-list" maxlength="3" ${sty("width:6rem;text-transform:uppercase")} placeholder="USD"></label><label class="field">1 ${e.currency} = <input id="x-rate" type="number" step="any" min="0" ${sty("width:8rem")}></label></div>`)}<div id="x-out" class="small" data-no-translate></div>`)}
  </div>
  ${tile("activity", 8, tl("byActivity"), tl("activitySub"), html`<div class="table-wrap"><table class="ui-table"><thead><tr><th>${tl("activity")}</th><th class="num">${tl("total")}</th><th class="num">${tl("share")}</th></tr></thead><tbody>${actRows.length ? actRows.map(([k, v]) => html`<tr><td data-no-translate>${k}</td><td class="num">${money(v, e.currency)}</td><td class="num">${total ? Math.round((v / total) * 100) : 0}%</td></tr>`) : html`<tr><td colspan="3" class="muted">${tl("nothingYet")}</td></tr>`}</tbody></table></div>`)}`, app);
  bindTop(); bindEvent(e);
}

// every section is the shared tile: header with a line under it, foldable, and arrangeable under a fixed name
const tile = (name, tone, title, sub, body) => tileView(title, body, { sub, bentoId: name, cls: `ui-head-tone ui-tone--${tone}` });
// the list of payments as plain text, to paste into a message to the others
async function copyPayments(e, payments, person) {
  const text = [e.name, ...payments.map((p) => `${person(p.from)} ${tl("pays")} ${person(p.to)} ${money(p.cents, e.currency)}`)].join("\n");
  try { await navigator.clipboard.writeText(text); toast(tl("copied")); } catch { toast(tl("couldNotCopy"), { tone: "warn" }); }
}
const totalOf = (x) => Object.values(byActivity(x, effRates(x), x.currency, "")).reduce((sum, v) => sum + v, 0);
function statusChip(e) {
  const state = statusOf(e);
  return html`<span class="chip chip--pill chip--tag">${({ open: tl("state_open"), paid: tl("state_paid"), archived: tl("state_archived") })[state]}${e.paidOn ? html` <span data-no-translate>${e.paidOn}</span>` : ""}</span>`;
}

function formView(e) {
  const x = edit ? e.expenses.find((y) => y.id === edit) : null;
  const who = x?.split?.who || Object.fromEntries(e.people.map((p) => [p.id, 1]));
  const mode = x?.split?.mode || "equal";
  const payers = typeof x?.paidBy === "object" ? x.paidBy : null;
  return html`<form id="f-exp">
    <div class="cluster cluster--end">
      <label class="field">${tl("what")} <input name="title" list="hub-parties" required maxlength="120" .value=${x?.title || ""}></label>
      <label class="field">${tl("date")} <input name="date" type="date" .value=${x?.date || localDate()}></label>
      <label class="field">${tl("activity")} <input name="activity" list="act-list" maxlength="60" .value=${x?.activity || ""} placeholder="${tl("dinnerHotelDay3")}"></label>
      <datalist id="act-list" data-no-translate>${[...new Set(e.expenses.map((y) => y.activity).filter(Boolean))].map((a) => html`<option>${a}</option>`)}</datalist>
      <label class="field">${tl("amount")} <input name="amount" type="number" step="0.01" min="0" required ${sty("width:8rem")} .value=${String(x?.amount ?? "")}></label>
      <label class="field">${tl("currency")} <input name="currency" list="cur-list" maxlength="3" required ${sty("width:5rem;text-transform:uppercase")} .value=${x?.currency || e.currency}></label>
      <label class="field" title="${tl("leaveEmptyToUseThe")}">${tl("myRate")} <input name="rate" type="number" step="any" min="0" ${sty("width:7rem")} .value=${String((x && ownRate(x, e.currency)) || "")}></label>
      <label class="field">${tl("source")} <select name="source"><option value="">—</option>${repeat(e.sources, (s) => s.id, (s) => html`<option value=${s.id} ?selected=${x?.source === s.id} data-no-translate>${s.name}</option>`)}</select></label>
    </div>
    <div class="cluster cluster--end"><label class="field">${tl("paidBy")} <select name="paidBy"><option value="">${tl("choose")}</option>${repeat(e.people, (p) => p.id, (p) => html`<option value=${p.id} ?selected=${x?.paidBy === p.id} data-no-translate>${p.name}</option>`)}<option value="*" ?selected=${!!payers}>${tl("severalPeople")}</option></select></label>
      <div id="payers" ?hidden=${!payers}>${repeat(e.people, (p) => p.id, (p) => html`<label class="field"><span data-no-translate>${p.name}</span> ${tl("paid2")} <input data-payer=${p.id} type="number" step="0.01" min="0" ${sty("width:7rem")} .value=${String(payers?.[p.id] ?? "")}></label>`)}</div>
      <label class="field">${tl("split")} <select name="mode">${[["equal", tl("equally")], ["percent", tl("byPercentage")], ["shares", tl("byShares")], ["exact", tl("exactAmounts")]].map(([k, l]) => html`<option value=${k} ?selected=${mode === k}>${l}</option>`)}</select></label></div>
    <div class="people-grid" id="who"><strong>${tl("in")}</strong><strong>${tl("person")}</strong><strong id="who-h">${mode === "percent" ? "%" : mode === "shares" ? tl("shares") : mode === "exact" ? tl("amount") : ""}</strong>
      ${repeat(e.people, (p) => p.id, (p) => html`<input type="checkbox" aria-label=${p.name} data-in=${p.id} ?checked=${p.id in who} data-no-translate><span data-no-translate>${p.name}</span><input data-val=${p.id} aria-label=${tl("amountOf", { name: p.name })} type="number" step="any" min="0" .value=${String(who[p.id] ?? "")} ?hidden=${mode === "equal"}>`)}</div>
    <details ?open=${e.lang === "nl"}><summary>${tl("dutchWording")}</summary><div class="cluster cluster--end">
      <label class="field">${tl("whatNl")} <input name="titleNl" maxlength="120" .value=${x?.titleNl || ""}></label>
      <label class="field">${tl("activityNl")} <input name="activityNl" maxlength="60" .value=${x?.activityNl || ""}></label>
      <label class="field">${tl("noteNl")} <input name="noteNl" maxlength="200" .value=${x?.noteNl || ""}></label></div></details>
    <div class="cluster cluster--end"><button class="btn" type="submit">${edit ? tl("saveChanges") : tl("addExpense")}</button>${edit ? html`<button class="btn btn--ghost" id="f-cancel" type="button">${tl("cancel")}</button>` : ""}</div></form>`;
}

function bindTop() {
  if ($("#own")) $("#own").onclick = () => goProfile("main");
  const change = (e, set, done) => {
    const before = { closed: e.closed, paidOn: e.paidOn };
    set(e); save(); render();
    toast(done, { action: { label: tl("undo"), run: () => { Object.assign(e, before); save(); render(); } } });
  };
  if ($("#ev-paid")) $("#ev-paid").onclick = () => { const e = ev(); if (e) change(e, (x) => { x.paidOn = x.paidOn ? "" : localDate(); }, e.paidOn ? tl("reopened", { name: e.name }) : tl("markedPaid", { name: e.name })); };
  if ($("#ev-arch")) $("#ev-arch").onclick = () => { const e = ev(); if (e) change(e, (x) => { x.closed = !x.closed; }, e.closed ? tl("restored", { name: e.name }) : tl("archived", { name: e.name })); };
  $("#ev-new").onclick = async () => {
    const name = String(await ask({ title: tl("newEvent"), input: { label: tl("nameOfTheEventOr"), value: "" }, cancel: tl("cancel") }) || "").trim(); if (!name) return;
    const typed = await ask({ title: tl("newEvent"), input: { label: tl("currencyToSettleIn"), value: S.base || "EUR" }, cancel: tl("cancel") }); if (typed === null) return;
    const c = code(typed); if (!c) { toast(tl("badCurrency"), { tone: "warn" }); return; }
    if (!loaded) return;
    const e = { id: uid(), name: name.slice(0, 80), currency: c, created: new Date().toISOString(), closed: false, people: [], sources: [{ id: uid(), name: tl("cash") }, { id: uid(), name: tl("card") }], rates: {}, expenses: [] };
    S.events.unshift(e); S.base = c; pick(e.id); save(); render();
  };
  if ($("#ev-del")) $("#ev-del").onclick = async () => {
    const e = ev(); if (!e) return;
    if (!await ask({ title: tl("deleteEventNamed", { name: e.name }), text: tl("cannotBeUndone"), ok: tl("delete"), cancel: tl("cancel"), tone: "danger" })) return;
    S.events = S.events.filter((x) => x.id !== e.id); pick(S.events[0]?.id || null); save(); render();
  };
  if ($("#ev-pdf")) $("#ev-pdf").onclick = () => { const e = ev(); if (e) printEvent(e, effRates(e)); };
  if ($("#ev-csv")) $("#ev-csv").onclick = () => {
    const e = ev();
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob(["\uFEFF" + eventCsv(inLanguage(e, e.lang), effRates(e))], { type: "text/csv" }));
    a.href = url; a.download = e.name.replace(/[^\w-]+/g, "_") + ".csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}

function bindEvent(e) {
  const touch = () => { save(); render(); };
  $("#f-person").onsubmit = (x) => { x.preventDefault(); const n = $("#p-name").value.trim(); if (n) { e.people.push({ id: uid(), name: n }); $("#p-name").value = ""; touch(); $("#p-name").focus(); } };
  $("#f-source").onsubmit = (x) => { x.preventDefault(); const n = $("#s-name").value.trim(); if (n) { e.sources.push({ id: uid(), name: n }); $("#s-name").value = ""; touch(); $("#s-name").focus(); } };
  document.querySelectorAll("[data-rm-person]").forEach((b) => /** @type {any} */ (b).onclick = () => { const id = /** @type {any} */ (b).dataset.rmPerson; if (e.expenses.some((x) => id in (x.split.who || {}) || x.paidBy === id || id in (typeof x.paidBy === "object" ? x.paidBy : {}))) { toast(tl("thisPersonIsInExpenses"), { tone: "warn" }); return; } e.people = e.people.filter((p) => p.id !== id); touch(); });
  document.querySelectorAll("[data-rm-source]").forEach((b) => /** @type {any} */ (b).onclick = () => { e.sources = e.sources.filter((s) => s.id !== /** @type {any} */ (b).dataset.rmSource); touch(); });
  $("#e-cur").onchange = async (x) => {
    const input = /** @type {any} */ (x.target), c = code(input.value);
    if (c === e.currency) { render(); return; }
    if (!c) { toast(tl("badCurrency"), { tone: "warn" }); input.value = e.currency; return; }
    if ((e.expenses.length || Object.keys(e.rates || {}).length) && !await ask({ title: tl("changeCurrencyTo", { cur: c }), text: tl("changeCurrencyText", { old: e.currency, cur: c }), ok: tl("change"), cancel: tl("cancel") })) { input.value = e.currency; return; }
    rebase(e, c); S.base = c; rateNote = ""; resetForm(); touch();
  };
  document.querySelectorAll("[data-rate]").forEach((i) => /** @type {any} */ (i).onchange = () => { const v = Number(/** @type {any} */ (i).value); if (v > 0) e.rates[/** @type {any} */ (i).dataset.rate] = { rate: v, manual: true }; else delete e.rates[/** @type {any} */ (i).dataset.rate]; touch(); });
  if ($("#rates-get")) $("#rates-get").onclick = async () => {
    const to = e.currency, need = [...new Set(e.expenses.map((x) => x.currency).filter((c) => c !== to))];
    if (!need.length || gettingRates) return;
    gettingRates = true; rateNote = ""; render();
    try {
      const r = await fetch(`/api/rates?to=${to}&from=${need.join(",")}`), j = await r.json();
      if (!r.ok) throw new Error(j.error);
      // the settle currency may have changed while we waited: these rates are then into the wrong one
      if (e.currency === to) {
        for (const [c, rate] of Object.entries(j.rates)) if (!e.rates[c]?.manual) e.rates[c] = { rate, manual: false, date: j.dates?.[c] };
        if (j.unsupported?.length) rateNote = tl("noEcbRate", { codes: j.unsupported.join(", ") });
        save();
      }
    } catch { rateNote = tl("couldNotGetRatesType"); }
    gettingRates = false; render();
  };
  const f = $("#f-exp"), recount = () => { const m = f.mode.value; $("#who-h").textContent = m === "percent" ? "%" : m === "shares" ? tl("shares") : m === "exact" ? tl("amount") : ""; f.querySelectorAll("[data-val]").forEach((i) => { i.hidden = m === "equal"; }); };
  f.mode.onchange = recount; recount();
  f.paidBy.onchange = () => { $("#payers").hidden = f.paidBy.value !== "*"; };
  f.onsubmit = (x) => {
    x.preventDefault();
    const who = {}; f.querySelectorAll("[data-in]").forEach((c) => { if (c.checked) { const v = f.querySelector(`[data-val="${c.dataset.in}"]`).value; who[c.dataset.in] = f.mode.value === "equal" ? 1 : Number(v) || 0; } });
    let paidBy = f.paidBy.value;
    if (paidBy === "*") { paidBy = {}; f.querySelectorAll("[data-payer]").forEach((i) => { if (Number(i.value) > 0) paidBy[i.dataset.payer] = Number(i.value); }); }
    const old = e.expenses.find((y) => y.id === edit);
    const draft = { id: edit || uid(), title: f.title.value.trim(), date: f.date.value, activity: f.activity.value.trim(), source: f.source.value, amount: Number(f.amount.value), currency: f.currency.value.trim().toUpperCase(), rate: null, note: old?.note || "", paidBy, split: { mode: f.mode.value, who } };
    for (const nl of Object.values(DUTCH_FIELDS)) { const value = f[nl].value.trim(); if (value) draft[nl] = value; }
    const bad = problems(draft, e.people, tl);
    if (bad.length) { msg = bad.join(" "); render(); return; }
    e.expenses = upsert(e.expenses, withRate(draft, Number(f.rate.value), old, e.currency));
    resetForm(); touch();
  };
  if ($("#f-cancel")) $("#f-cancel").onclick = () => { resetForm(); render(); };
  document.querySelectorAll("[data-edit]").forEach((b) => /** @type {any} */ (b).onclick = () => { resetForm(); edit = /** @type {any} */ (b).dataset.edit; render(); $("#f-exp").scrollIntoView({ behavior: "smooth" }); });
  document.querySelectorAll("[data-del]").forEach((b) => /** @type {any} */ (b).onclick = async () => {
    const id = /** @type {any} */ (b).dataset.del;
    if (!await ask({ title: tl("deleteThisExpense"), text: tl("cannotBeUndone"), ok: tl("delete"), cancel: tl("cancel"), tone: "danger" })) return;
    e.expenses = e.expenses.filter((y) => y.id !== id); if (edit === id) resetForm(); touch();
  });
  const conv = () => { const r = Number($("#x-rate").value), c = $("#x-cur").value.toUpperCase(); const { net } = balances(e, effRates(e), e.currency); const tx = settle(net); const person = (id) => e.people.find((p) => p.id === id)?.name; draw(r > 0 && c.length === 3 ? tx.map((t, i) => html`${i ? html`<br>` : ""}${person(t.from)} → ${person(t.to)}: ${money(convertCents(t.cents, r), c)}`) : "", $("#x-out")); };
  $("#x-rate").oninput = conv; $("#x-cur").oninput = conv; conv();
}

initFeedback(); drawProfiles(); hubNames(() => profile);
{ const ld = startLoad({ label: "Splitter" }); ld.step(tl("readingEvents"), 0, 1, tl("serverReading"));
  load().then(() => ld.done()).catch((e) => { ld.fail(e); status("Error: " + e.message); showPageError(e, { message: tl("couldNotLoadYourEvents") }); }); }
