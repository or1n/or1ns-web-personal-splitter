// Splitter: local server. Serves the page and keeps one JSON file in %LOCALAPPDATA%\PersonalSuite\splitter (optional copy to the server folder).
import { existsSync, cpSync, renameSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdir, copyFile, stat, readdir } from "node:fs/promises";
import { demoState } from "./js/demo.mjs";
import { shield } from "../../shared/node/guard.mjs";
import { userDataDir, startMirror, storageRoutes } from "../../shared/node/userdir.mjs";
import { send, readJson, serveFile, guard, isSharedAsset } from "../../shared/node/http.mjs";
import { serveAppFile } from "../../shared/node/asset-links.mjs";
import { writeAtomic, readJsonFile } from "../../shared/node/files.mjs";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const SHARED = resolve(ROOT, "..", "..", "shared");
const DATA = userDataDir({ suite: "PersonalSuite", app: "splitter" });
{ const old = join(DATA, "..", "reiskas"); if (existsSync(old) && !existsSync(join(DATA, "splitter.json"))) { cpSync(old, DATA, { recursive: true }); if (existsSync(join(DATA, "reiskas.json"))) renameSync(join(DATA, "reiskas.json"), join(DATA, "splitter.json")); console.log("Splitter: copied the data from the old Reiskas folder"); } }
const STORE = { suite: "PersonalSuite", app: "splitter", dir: DATA }; startMirror(STORE);
// Profiles: "main" is splitter.json (as before); every other profile is its own folder profiles/<name>/splitter.json.
const PROFILE_RE = /^[a-z0-9][a-z0-9-]{0,30}$/;
const fileOf = (profile) => (profile === "main" ? join(DATA, "splitter.json") : join(DATA, "profiles", profile, "splitter.json"));
const backupsOf = (profile) => (profile === "main" ? join(DATA, "backups") : join(DATA, "profiles", profile, "backups"));
/** No ?profile=: "main" (your own data) when it exists, else the shipped example profile, so a fresh clone needs no real data. */
const defaultProfile = () => (existsSync(fileOf("main")) ? "main" : "jane-doe");
function profileOf(url) {
  const p = url.searchParams.get("profile") || defaultProfile();
  if (!PROFILE_RE.test(p)) throw Object.assign(new Error("Bad profile name (a to z, 0 to 9 and dashes)"), { status: 400 });
  return p;
}
async function listProfiles() {
  const dirs = await readdir(join(DATA, "profiles"), { withFileTypes: true }).catch(() => []);
  return ["main", ...dirs.filter((d) => d.isDirectory() && PROFILE_RE.test(d.name)).map((d) => d.name).sort()];
}
const PORT = Number(process.env.SUITE_PORT || process.env.PORT) || 8780;   // the Personal suite's port (one port per suite)
const HEADER = "x-splitter-app";
const EMPTY = () => ({ v: 1, saved: null, base: "EUR", rates: {}, events: [] });

let queue = Promise.resolve();
const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };
const str = (v, n = 80) => String(v ?? "").slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Keep only what the page defines, with limits, so a bad request cannot fill the disk or break the file.
function clean(body) {
  const rates = {};
  for (const [k, v] of Object.entries(body.rates || {}).slice(0, 60)) if (/^[A-Z]{3}$/.test(k)) rates[k] = { rate: num(v?.rate ?? v), manual: !!v?.manual, at: str(v?.at, 30) };
  const events = (Array.isArray(body.events) ? body.events : []).slice(0, 200).map((e) => ({
    id: str(e.id, 40), name: str(e.name), currency: /^[A-Z]{3}$/.test(e.currency) ? e.currency : "EUR", created: str(e.created, 30), closed: !!e.closed,
    people: (e.people || []).slice(0, 60).map((p) => ({ id: str(p.id, 40), name: str(p.name, 40) })),
    sources: (e.sources || []).slice(0, 30).map((s) => ({ id: str(s.id, 40), name: str(s.name, 40) })),
    rates: Object.fromEntries(Object.entries(e.rates || {}).slice(0, 40).filter(([k]) => /^[A-Z]{3}$/.test(k)).map(([k, v]) => [k, { rate: num(v?.rate ?? v), manual: !!v?.manual }])),
    expenses: (e.expenses || []).slice(0, 5000).map((x) => ({
      id: str(x.id, 40), title: str(x.title, 120), date: str(x.date, 10), activity: str(x.activity, 60), source: str(x.source, 40), amount: num(x.amount),
      currency: /^[A-Z]{3}$/.test(x.currency) ? x.currency : "EUR", rate: x.rate ? num(x.rate) : null, note: str(x.note, 300),
      paidBy: typeof x.paidBy === "string" ? str(x.paidBy, 40) : Object.fromEntries(Object.entries(x.paidBy || {}).slice(0, 60).map(([k, v]) => [str(k, 40), num(v)])),
      split: { mode: ["equal", "percent", "exact", "shares"].includes(x.split?.mode) ? x.split.mode : "equal", who: Object.fromEntries(Object.entries(x.split?.who || {}).slice(0, 60).map(([k, v]) => [str(k, 40), num(v)])) },
    })),
  }));
  return { v: 1, base: /^[A-Z]{3}$/.test(body.base) ? body.base : "EUR", rates, events };
}

const readData = (profile = "main") => readJsonFile(fileOf(profile), EMPTY());
const writeData = (body, profile = "main") => serial(async () => {
  const FILE = fileOf(profile), BACKUPS = backupsOf(profile);
  const before = await readData(profile);
  if (body.base_saved !== undefined && before.saved && body.base_saved !== before.saved) throw Object.assign(new Error("Changed in another tab; reloading."), { status: 409 });
  await mkdir(BACKUPS, { recursive: true });
  const copy = join(BACKUPS, `splitter-${new Date().toISOString().slice(0, 10)}.json`);
  if (before.saved && !(await stat(copy).catch(() => null))) await copyFile(FILE, copy);
  const saved = new Date().toISOString();
  await writeAtomic(FILE, JSON.stringify({ ...clean(body), saved }, null, 2) + "\n");
  return { ok: true, saved };
});

// The example profile "jane-doe" (a made-up trip) is written once, so there is always something to look at and to photograph.
(async () => {
  try { if (!(await stat(fileOf("jane-doe")).catch(() => null))) await writeData(demoState(), "jane-doe"); }
  catch (e) { console.error("demo profile:", e?.message); }
})();

async function api(req, res, url) {
  const p = url.pathname;
  if (req.method === "GET" && p === "/api/profiles") return send(res, 200, { profiles: await listProfiles(), default: defaultProfile() });
  if (req.method === "POST" && p === "/api/profiles") {
    const body = await readJson(req);
    const name = String(body?.name ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 31);
    if (!PROFILE_RE.test(name)) return send(res, 400, { error: "Give the profile a name with letters or digits" });
    if ((await listProfiles()).includes(name)) return send(res, 409, { error: "That profile exists" });
    await writeData(EMPTY(), name);
    return send(res, 200, { ok: true, name });
  }
  if (req.method === "GET" && p === "/api/state") return send(res, 200, await readData(profileOf(url)));
  if (req.method === "POST" && p === "/api/state") { try { return send(res, 200, await writeData(await readJson(req, 8 * 1024 * 1024), profileOf(url))); } catch (e) { return send(res, e.status || 400, { error: e.message }); } }
  return send(res, 404, { error: "not found" });
}

export const handler = async (req, res) => {
  if (shield(req, res)) return;
  try {
    const blocked = guard(req, { port: PORT, header: HEADER });
    if (blocked) return send(res, 403, { error: blocked });
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/storage") && await storageRoutes(req, res, url.pathname, STORE, { send: (r, st, b) => send(r, st, b), readJson })) return;
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (url.pathname.startsWith("/shared/")) {
      const rel = decodeURIComponent(url.pathname.slice("/shared/".length));
      if (!isSharedAsset(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
      return await serveFile(res, SHARED, rel);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (/^(data|tests)\//.test(rel) || /^package(-lock)?\.json$/.test(rel) || /^server\.mjs$/.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return await serveAppFile(req, res, ROOT, rel, SHARED);
  } catch (e) { return send(res, e.status || 500, { error: e.message }); }
};
// run on its own, or mounted by the personal suite server (one port for every personal app)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log("Expense Splitter runs inside the Personal suite: start personal/tray/Start Personal.cmd, then open http://localhost:8780/splitter/");
  process.exit(1);
}
