// The data file: what may be stored (clean), one-at-a-time saves with a "saved" stamp, and the one-off pick-up of the old Reiskas data.
// Nothing here runs on import, so the tests can use temp folders.
import { existsSync, cpSync, mkdirSync, copyFileSync, readdirSync, writeFileSync, constants } from "node:fs";
import { join } from "node:path";
import { mkdir, copyFile, stat } from "node:fs/promises";
import { writeAtomic, readJsonFile } from "../../../shared/node/files.mjs";

export const LIMITS = { events: 200, people: 60, sources: 30, expenses: 5000, tableRates: 60, eventRates: 40 };
export const EMPTY = () => ({ v: 1, saved: null, base: "EUR", rates: {}, events: [] });
const CODE = /^[A-Z]{3}$/;
const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, n = 80) => String(v ?? "").slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Over a limit is refused, never cut: cutting would delete the owner's data without a word.
const within = (list, max, what) => { if (list.length > max) throw fail(413, `Too many ${what} (at most ${max}); nothing was saved`); return list; };
const code = (v, what) => { if (typeof v !== "string" || !CODE.test(v)) throw fail(400, `Bad currency code for ${what}; nothing was saved`); return v; };
const entries = (o, max, what) => within(Object.entries(o || {}), max, what);
const numbers = (o, what) => Object.fromEntries(entries(o, LIMITS.people, what).map(([k, v]) => [str(k, 40), num(v)]));
const rateTable = (o, max) => Object.fromEntries(entries(o, max, "exchange rates").filter(([k]) => CODE.test(k))
  .map(([k, v]) => [k, { rate: num(v?.rate ?? v), manual: !!v?.manual, ...(v?.at ? { at: str(v.at, 30) } : {}), ...(v?.date ? { date: str(v.date, 10) } : {}) }]));

// optional Dutch wording next to what was typed; left out when empty
const dutch = (o, fields) => Object.fromEntries(fields.filter(([key]) => o[key]).map(([key, max]) => [key, str(o[key], max)]));

/** Keep only what the page defines, with limits, so a bad request cannot fill the disk or break the file. */
export function clean(body) {
  const events = within(Array.isArray(body.events) ? body.events : [], LIMITS.events, "events").map((e) => ({
    id: str(e.id, 40), name: str(e.name), currency: code(e.currency, "an event"), created: str(e.created, 30), closed: !!e.closed,
    ...(/^\d{4}-\d{2}-\d{2}$/.test(e.paidOn) ? { paidOn: e.paidOn } : {}),
    ...(["en", "nl"].includes(e.lang) ? { lang: e.lang } : {}),
    people: within(e.people || [], LIMITS.people, "people").map((p) => ({ id: str(p.id, 40), name: str(p.name, 40) })),
    sources: within(e.sources || [], LIMITS.sources, "sources").map((s) => ({ id: str(s.id, 40), name: str(s.name, 40), ...dutch(s, [["nameNl", 40]]) })),
    rates: rateTable(e.rates, LIMITS.eventRates),
    expenses: within(e.expenses || [], LIMITS.expenses, "expenses").map((x) => ({
      id: str(x.id, 40), title: str(x.title, 120), date: str(x.date, 10), activity: str(x.activity, 60), source: str(x.source, 40), amount: num(x.amount),
      currency: code(x.currency, "an expense"), rate: x.rate ? num(x.rate) : null,
      ...(CODE.test(x.rateTo) ? { rateTo: x.rateTo } : {}), note: str(x.note, 300),
      ...dutch(x, [["titleNl", 120], ["noteNl", 300], ["activityNl", 60]]),
      paidBy: typeof x.paidBy === "string" ? str(x.paidBy, 40) : numbers(x.paidBy, "payers"),
      split: { mode: ["equal", "percent", "exact", "shares"].includes(x.split?.mode) ? x.split.mode : "equal", who: numbers(x.split?.who, "people in a split") },
    })),
  }));
  return { v: 1, base: body.base === undefined ? "EUR" : code(body.base, "the default"), rates: rateTable(body.rates, LIMITS.tableRates), events };
}

/** "main" is <dir>/splitter.json; every other profile is <dir>/profiles/<name>/splitter.json. */
export function createStore(dir) {
  const rootOf = (profile) => (profile === "main" ? dir : join(dir, "profiles", profile));
  const fileOf = (profile) => join(rootOf(profile), "splitter.json");
  let queue = Promise.resolve();
  const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };
  const readData = (profile = "main") => readJsonFile(fileOf(profile), EMPTY());
  const writeData = (body, profile = "main") => serial(async () => {
    const file = fileOf(profile), backups = join(rootOf(profile), "backups");
    const before = await readData(profile);
    // a file that has a stamp is only replaced by someone who read that stamp
    if (before.saved && body.base_saved !== before.saved) throw fail(409, "Changed in another tab; reloading.");
    const next = clean(body);
    await mkdir(backups, { recursive: true });
    const copy = join(backups, `splitter-${new Date().toISOString().slice(0, 10)}.json`);
    if (before.saved && !(await stat(copy).catch(() => null))) await copyFile(file, copy);
    // strictly newer than the one it replaces, so two saves in the same millisecond still differ
    const saved = new Date(Math.max(Date.now(), (Date.parse(before.saved) || 0) + 1)).toISOString();
    await writeAtomic(file, JSON.stringify({ ...next, saved }, null, 2) + "\n");
    return { ok: true, saved };
  });
  return { fileOf, readData, writeData };
}

/**
 * Once: bring data from the old "reiskas" folder(s) into `dir`. Only ever adds files; nothing existing is overwritten, renamed or deleted.
 * A marker file stops it from running again. Returns true when something was copied.
 */
export function adoptOld(dir, olds) {
  const marker = join(dir, ".reiskas-done"), found = olds.filter((o) => existsSync(o));
  if (existsSync(marker) || !found.length) return false;
  let copied = false;
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, "splitter.json"))) for (const old of found) { cpSync(old, dir, { recursive: true, force: false }); copied = true; }
  const profiles = join(dir, "profiles");
  const folders = [dir, ...(existsSync(profiles) ? readdirSync(profiles, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(profiles, d.name)) : [])];
  for (const f of folders) if (existsSync(join(f, "reiskas.json")) && !existsSync(join(f, "splitter.json"))) { copyFileSync(join(f, "reiskas.json"), join(f, "splitter.json"), constants.COPYFILE_EXCL); copied = true; }
  writeFileSync(marker, new Date().toISOString() + "\n");
  return copied;
}
