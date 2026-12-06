// Wie Betaalt Wat: the page. State lives in one JSON file via the local server; all maths is in calc.mjs.
import { cents, fromCents, owed, paid, rateOf, balances, settle, shareTotals, byActivity, problems, convertCents } from "./calc.mjs";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const HDR = { "Content-Type": "application/json", "x-splitter-app": "1" };
const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "TRY", "THB", "IDR", "MXN", "BRL", "ZAR", "CNY", "HKD", "KRW", "NZD", "SGD", "MYR", "PHP", "INR", "VND", "AED", "MAD"];
const money = (c, cur) => { try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(fromCents(c)); } catch { return fromCents(c).toFixed(2) + " " + cur; } };

let S = { base: "EUR", rates: {}, events: [], saved: null };
let cur = null, edit = null, timer = 0, msg = "";
const ev = () => S.events.find((e) => e.id === cur) || null;
const status = (t) => { const el = $("#status"); if (el) el.textContent = t; };

async function load() {
  S = await (await fetch("/api/state", { cache: "no-store" })).json();
  S.events ||= []; cur = localStorage.getItem("splitter.event") || S.events[0]?.id || null;
  if (!ev()) cur = S.events[0]?.id || null;
  render();
}
function save() {
  status("Saving…"); clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const r = await fetch("/api/state", { method: "POST", headers: HDR, body: JSON.stringify({ ...S, base_saved: S.saved }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      S.saved = j.saved; status("Saved " + new Date().toLocaleTimeString());
    } catch (e) { status("Not saved: " + e.message); if (/another tab/.test(e.message)) load(); }
  }, 400);
}
const effRates = (e) => Object.fromEntries(Object.entries(e.rates || {}).map(([k, v]) => [k, v.rate]));

function render() {
  const e = ev(), app = $("#app");
  const top = `<section class="tile"><div class="row">
    <label class="field">Event or trip <select id="ev-sel">${S.events.map((x) => `<option value="${x.id}"${x.id === cur ? " selected" : ""}>${esc(x.name)}</option>`).join("") || "<option>none yet</option>"}</select></label>
    <button class="btn" id="ev-new" type="button">New event</button>
    ${e ? `<button class="btn btn--ghost" id="ev-del" type="button">Delete event</button><button class="btn btn--ghost" id="ev-csv" type="button">Export CSV</button>` : ""}
  </div></section>`;
  if (!e) { app.innerHTML = top + `<section class="tile"><p>Make an event (a holiday, a dinner, a weekend), add the people, then every payment: who paid, how much, in which currency, and who took part.</p></section>`; bindTop(); return; }
  const rates = effRates(e), { net, missing } = balances(e, rates, e.currency), tx = settle(net), shares = shareTotals(e, rates, e.currency), acts = byActivity(e, rates, e.currency);
  const person = (id) => e.people.find((p) => p.id === id)?.name || "?";
  const paidTot = Object.fromEntries(e.people.map((p) => [p.id, 0]));
  for (const x of e.expenses) { const r = rateOf(x, rates, e.currency); if (r == null) continue; for (const [id, c] of Object.entries(paid(x))) paidTot[id] = (paidTot[id] || 0) + Math.round(c * r); }
  const total = Object.values(acts).reduce((t, v) => t + v, 0);
  const usedCur = [...new Set(e.expenses.map((x) => x.currency).filter((c) => c !== e.currency))];
  app.innerHTML = top + `
  <div class="grid2">
    <section class="tile"><h2>People</h2>
      <div class="row">${e.people.map((p) => `<span class="chip">${esc(p.name)}<button type="button" data-rm-person="${p.id}" aria-label="Remove ${esc(p.name)}">×</button></span>`).join("")}</div>
      <form id="f-person" class="row"><label class="field">Add a person <input id="p-name" maxlength="40" required></label><button class="btn" type="submit">Add</button></form>
      <h2>Sources</h2><p class="small muted">Where the money came from: a card, cash, a shared account.</p>
      <div class="row">${e.sources.map((s) => `<span class="chip">${esc(s.name)}<button type="button" data-rm-source="${s.id}" aria-label="Remove ${esc(s.name)}">×</button></span>`).join("")}</div>
      <form id="f-source" class="row"><label class="field">Add a source <input id="s-name" maxlength="40" required></label><button class="btn" type="submit">Add</button></form>
    </section>
    <section class="tile"><h2>Currency and exchange rates</h2>
      <label class="field">Settle in <input id="e-cur" list="cur-list" value="${esc(e.currency)}" maxlength="3" style="width:6rem;text-transform:uppercase"></label>
      <datalist id="cur-list">${CURRENCIES.map((c) => `<option>${c}</option>`).join("")}</datalist>
      <p class="small muted">1 unit of the currency = this much ${esc(e.currency)}. Type your own rate (what your card or the exchange desk gave you), or get today's rate.</p>
      <div class="table-wrap"><table><thead><tr><th>Currency</th><th class="num">Rate</th><th></th></tr></thead><tbody>
        ${usedCur.map((c) => `<tr><td>${c}</td><td class="num"><input data-rate="${c}" type="number" step="any" min="0" style="width:8rem" value="${e.rates?.[c]?.rate ?? ""}" placeholder="not set"></td><td>${e.rates?.[c]?.manual ? '<span class="chip">my rate</span>' : e.rates?.[c] ? '<span class="chip">ECB</span>' : '<span class="neg small">needed</span>'}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Every expense is in ${esc(e.currency)}.</td></tr>`}
      </tbody></table></div>
      ${usedCur.length ? `<button class="btn btn--ghost" id="rates-get" type="button" title="Asks api.frankfurter.app (European Central Bank rates) for these currency codes only">Get today's rates</button>` : ""}
      ${missing.length ? `<p class="msg msg--bad">${missing.length} expense(s) have no rate and are left out of the totals.</p>` : ""}
    </section>
  </div>
  <section class="tile"><h2>${edit ? "Change the expense" : "Add an expense"}</h2>${formHtml(e)}<p class="msg ${msg ? "msg--bad" : ""}" id="f-msg" role="alert">${esc(msg)}</p></section>
  <section class="tile"><h2>Expenses <span class="muted small">${e.expenses.length} · ${money(total, e.currency)}</span></h2><div class="table-wrap"><table><thead><tr><th>Date</th><th>What</th><th>Activity</th><th>Source</th><th>Paid by</th><th class="num">Amount</th><th class="num">In ${esc(e.currency)}</th><th></th></tr></thead><tbody>
    ${[...e.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((x) => { const r = rateOf(x, rates, e.currency); return `<tr><td>${esc(x.date)}</td><td>${esc(x.title)}</td><td>${esc(x.activity)}</td><td>${esc(e.sources.find((s) => s.id === x.source)?.name || "")}</td><td>${esc(typeof x.paidBy === "string" ? person(x.paidBy) : Object.keys(x.paidBy).map(person).join(", "))}</td><td class="num">${money(cents(x.amount), x.currency)}</td><td class="num">${r == null ? '<span class="neg">no rate</span>' : money(Math.round(cents(x.amount) * r), e.currency)}</td><td><button class="btn btn--ghost btn--sm" data-edit="${x.id}" type="button">Edit</button> <button class="btn btn--ghost btn--sm" data-del="${x.id}" type="button">Delete</button></td></tr>`; }).join("") || `<tr><td colspan="8" class="muted">No expenses yet.</td></tr>`}
  </tbody></table></div></section>
  <div class="grid2">
    <section class="tile"><h2>Who owes what</h2><div class="table-wrap"><table><thead><tr><th>Person</th><th class="num">Paid</th><th class="num">Their share</th><th class="num">Balance</th></tr></thead><tbody>
      ${e.people.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${money(paidTot[p.id] || 0, e.currency)}</td><td class="num">${money(shares[p.id] || 0, e.currency)}</td><td class="num ${(net[p.id] || 0) >= 0 ? "pos" : "neg"}">${money(net[p.id] || 0, e.currency)}</td></tr>`).join("")}
    </tbody></table></div></section>
    <section class="tile"><h2>Settle up</h2>${tx.length ? `<ul>${tx.map((t) => `<li><strong>${esc(person(t.from))}</strong> pays <strong>${esc(person(t.to))}</strong> ${money(t.cents, e.currency)}</li>`).join("")}</ul><p class="small muted">${tx.length} payment(s) settle everything.</p>` : `<p class="muted">Everyone is even.</p>`}
      <div class="row"><label class="field">Show in another currency <input id="x-cur" list="cur-list" maxlength="3" style="width:6rem;text-transform:uppercase" placeholder="USD"></label><label class="field">1 ${esc(e.currency)} = <input id="x-rate" type="number" step="any" min="0" style="width:8rem"></label></div><div id="x-out" class="small"></div></section>
  </div>
  <section class="tile"><h2>By activity</h2><div class="table-wrap"><table><thead><tr><th>Activity</th><th class="num">Total</th><th class="num">Share</th></tr></thead><tbody>${Object.entries(acts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v, e.currency)}</td><td class="num">${total ? Math.round((v / total) * 100) : 0}%</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Nothing yet.</td></tr>`}</tbody></table></div></section>`;
  bindTop(); bindEvent(e);
}

function formHtml(e) {
  const x = edit ? e.expenses.find((y) => y.id === edit) : null;
  const who = x?.split?.who || Object.fromEntries(e.people.map((p) => [p.id, 1]));
  const mode = x?.split?.mode || "equal";
  const payers = typeof x?.paidBy === "object" ? x.paidBy : null;
  return `<form id="f-exp">
    <div class="row">
      <label class="field">What <input name="title" required maxlength="120" value="${esc(x?.title || "")}"></label>
      <label class="field">Date <input name="date" type="date" value="${esc(x?.date || new Date().toISOString().slice(0, 10))}"></label>
      <label class="field">Activity <input name="activity" list="act-list" maxlength="60" value="${esc(x?.activity || "")}" placeholder="Dinner, Hotel, Day 3…"></label>
      <datalist id="act-list">${[...new Set(e.expenses.map((y) => y.activity).filter(Boolean))].map((a) => `<option>${esc(a)}</option>`).join("")}</datalist>
      <label class="field">Amount <input name="amount" type="number" step="0.01" min="0" required style="width:8rem" value="${x?.amount ?? ""}"></label>
      <label class="field">Currency <input name="currency" list="cur-list" maxlength="3" required style="width:5rem;text-transform:uppercase" value="${esc(x?.currency || e.currency)}"></label>
      <label class="field" title="Leave empty to use the rate from the table">My rate <input name="rate" type="number" step="any" min="0" style="width:7rem" value="${x?.rate ?? ""}"></label>
      <label class="field">Source <select name="source"><option value="">—</option>${e.sources.map((s) => `<option value="${s.id}"${x?.source === s.id ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
    </div>
    <div class="row"><label class="field">Paid by <select name="paidBy"><option value="">choose…</option>${e.people.map((p) => `<option value="${p.id}"${x?.paidBy === p.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}<option value="*"${payers ? " selected" : ""}>several people</option></select></label>
      <div id="payers" ${payers ? "" : "hidden"}>${e.people.map((p) => `<label class="field">${esc(p.name)} paid <input data-payer="${p.id}" type="number" step="0.01" min="0" style="width:7rem" value="${payers?.[p.id] ?? ""}"></label>`).join("")}</div>
      <label class="field">Split <select name="mode">${[["equal", "Equally"], ["percent", "By percentage"], ["shares", "By shares"], ["exact", "Exact amounts"]].map(([k, l]) => `<option value="${k}"${mode === k ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <div class="people-grid" id="who"><strong>In</strong><strong>Person</strong><strong id="who-h">${mode === "percent" ? "%" : mode === "shares" ? "Shares" : mode === "exact" ? "Amount" : ""}</strong>
      ${e.people.map((p) => `<input type="checkbox" data-in="${p.id}"${p.id in who ? " checked" : ""}><span>${esc(p.name)}</span><input data-val="${p.id}" type="number" step="any" min="0" value="${who[p.id] ?? ""}" ${mode === "equal" ? "hidden" : ""}>`).join("")}</div>
    <div class="row"><button class="btn" type="submit">${edit ? "Save changes" : "Add expense"}</button>${edit ? `<button class="btn btn--ghost" id="f-cancel" type="button">Cancel</button>` : ""}</div></form>`;
}

function bindTop() {
  $("#ev-sel")?.addEventListener("change", (x) => { cur = x.target.value; localStorage.setItem("splitter.event", cur); edit = null; msg = ""; render(); });
  $("#ev-new")?.addEventListener("click", () => {
    const name = prompt("Name of the event or trip?"); if (!name) return;
    const c = (prompt("Currency to settle in?", S.base || "EUR") || "EUR").toUpperCase().slice(0, 3);
    const e = { id: uid(), name, currency: c, created: new Date().toISOString(), closed: false, people: [], sources: [{ id: uid(), name: "Cash" }, { id: uid(), name: "Card" }], rates: {}, expenses: [] };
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
  document.querySelectorAll("[data-rm-person]").forEach((b) => b.onclick = () => { const id = b.dataset.rmPerson; if (e.expenses.some((x) => id in (x.split.who || {}) || x.paidBy === id || id in (typeof x.paidBy === "object" ? x.paidBy : {}))) { alert("This person is in expenses. Delete or change those first."); return; } e.people = e.people.filter((p) => p.id !== id); touch(); });
  document.querySelectorAll("[data-rm-source]").forEach((b) => b.onclick = () => { e.sources = e.sources.filter((s) => s.id !== b.dataset.rmSource); touch(); });
  $("#e-cur").onchange = (x) => { const c = x.target.value.toUpperCase().slice(0, 3); if (/^[A-Z]{3}$/.test(c)) { e.currency = c; S.base = c; e.rates = {}; touch(); } };
  document.querySelectorAll("[data-rate]").forEach((i) => i.onchange = () => { const v = Number(i.value); if (v > 0) e.rates[i.dataset.rate] = { rate: v, manual: true }; else delete e.rates[i.dataset.rate]; touch(); });
  $("#rates-get")?.addEventListener("click", async () => {
    const need = [...new Set(e.expenses.map((x) => x.currency).filter((c) => c !== e.currency))];
    try {
      for (const c of need) { const j = await (await fetch(`https://api.frankfurter.app/latest?from=${c}&to=${e.currency}`)).json(); const r = j?.rates?.[e.currency]; if (r > 0 && !e.rates[c]?.manual) e.rates[c] = { rate: r, manual: false }; }
      touch();
    } catch { status("Could not get rates; type them in."); }
  });
  const f = $("#f-exp"), recount = () => { const m = f.mode.value; $("#who-h").textContent = m === "percent" ? "%" : m === "shares" ? "Shares" : m === "exact" ? "Amount" : ""; f.querySelectorAll("[data-val]").forEach((i) => { i.hidden = m === "equal"; }); };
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
  document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => { edit = b.dataset.edit; render(); $("#f-exp").scrollIntoView({ behavior: "smooth" }); });
  document.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { if (confirm("Delete this expense?")) { e.expenses = e.expenses.filter((y) => y.id !== b.dataset.del); touch(); } });
  const conv = () => { const r = Number($("#x-rate").value), c = $("#x-cur").value.toUpperCase(); const { net } = balances(e, effRates(e), e.currency); const tx = settle(net); const person = (id) => e.people.find((p) => p.id === id)?.name; $("#x-out").innerHTML = r > 0 && c.length === 3 ? tx.map((t) => `${esc(person(t.from))} → ${esc(person(t.to))}: ${money(convertCents(t.cents, r), c)}`).join("<br>") : ""; };
  $("#x-rate").oninput = conv; $("#x-cur").oninput = conv;
}

load().catch((e) => { status("Error: " + e.message); });
