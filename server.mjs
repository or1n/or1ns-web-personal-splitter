// Splitter: local server. Serves the page and keeps one JSON file in the userdata folder next to the repo (PersonalSuite/splitter; optional server copy).
import { chosenProfile } from "../../shared/node/active-profile.mjs";
import { dirname } from "node:path";
import { PROFILE_RE } from "../../shared/node/profile-store.mjs";
import { existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stat, readdir } from "node:fs/promises";
import { demoState } from "./js/demo.mjs";
import { getRates } from "./lib/rates.mjs";
import { shield } from "../../shared/node/guard.mjs";
import { suitePort } from "../../shared/node/suites.mjs";
import { userDataDir, startMirror, storageRoutes } from "../../shared/node/userdir.mjs";
import { send, readJson, serveFile, guard, isSharedAsset } from "../../shared/node/http.mjs";
import { profileRoutes } from "../../shared/node/profile-routes.mjs";
import { s as sc } from "../../shared/node/schema.mjs";
import { serveAppFile } from "../../shared/node/asset-links.mjs";
import { createStore, adoptOld, EMPTY } from "./lib/store.mjs";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const SHARED = resolve(ROOT, "..", "..", "shared");
const DATA = userDataDir({ suite: "PersonalSuite", app: "splitter" });
// data from before the app was renamed (Reiskas) is copied in once; the old files stay where they are
const OLD = [join(DATA, "..", "reiskas"), ...(!process.env.MSC_DATA_ROOT && process.env.LOCALAPPDATA ? [join(process.env.LOCALAPPDATA, "PersonalSuite", "reiskas")] : [])];
if (adoptOld(DATA, OLD)) console.log("Splitter: copied the data from the old Reiskas folder");
const STORE = { suite: "PersonalSuite", app: "splitter", dir: DATA }; startMirror(STORE);
// Profiles: "main" is splitter.json (as before); every other profile is its own folder profiles/<name>/splitter.json.
const { fileOf, readData, writeData } = createStore(DATA);
/** No ?profile=: "main" (your own data) when it exists, else the shipped example profile, so a fresh clone needs no real data. */
const defaultProfile = () => chosenProfile(dirname(DATA)) ?? (existsSync(fileOf("main")) ? "main" : "jane-doe");
function profileOf(url) {
  const p = url.searchParams.get("profile") || defaultProfile();
  if (!PROFILE_RE.test(p)) throw Object.assign(new Error("Bad profile name (a to z, 0 to 9 and dashes)"), { status: 400 });
  return p;
}
async function listProfiles() {
  const dirs = await readdir(join(DATA, "profiles"), { withFileTypes: true }).catch(() => []);
  return ["main", ...dirs.filter((d) => d.isDirectory() && PROFILE_RE.test(d.name)).map((d) => d.name).sort()];
}
const PORT = Number(process.env.SUITE_PORT || process.env.PORT) || suitePort("personal");   // the Personal suite's port (one port per suite)
const HEADER = "x-splitter-app";
// The example profile "jane-doe" (a made-up trip) is written once, so there is always something to look at and to photograph.
(async () => {
  try { if (!(await stat(fileOf("jane-doe")).catch(() => null))) await writeData(demoState(), "jane-doe"); }
  catch (e) { console.error("demo profile:", e?.message); }
})();

// C12: the profile and state routes are a route table (shared/node/profile-routes.mjs)
export const { table: apiRoutes, api } = profileRoutes({
  send, listProfiles, defaultProfile, profileOf, readData, writeData, emptyProfile: EMPTY,
  stateShape: sc.object({ base: sc.optional(sc.any()), rates: sc.optional(sc.any()), events: sc.optional(sc.any()), base_saved: sc.optional(sc.any()) }), notFound: "not found", stateErrorStatus: 400,
});

export const handler = async (req, res) => {
  if (shield(req, res)) return;
  try {
    const blocked = guard(req, { port: PORT, header: HEADER });
    if (blocked) return send(res, 403, { error: blocked });
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/storage") && await storageRoutes(req, res, url.pathname, STORE, { send: (r, st, b) => send(r, st, b), readJson })) return;
    if (url.pathname === "/api/rates" && req.method === "GET") return send(res, 200, await getRates({ to: url.searchParams.get("to"), from: url.searchParams.get("from") }));
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (url.pathname.startsWith("/shared/")) {
      const rel = decodeURIComponent(url.pathname.slice("/shared/".length));
      if (!isSharedAsset(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
      return await serveFile(res, SHARED, rel);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (/^(data|lib|tests)\//.test(rel) || /^package(-lock)?\.json$/.test(rel) || /^server\.mjs$/.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return await serveAppFile(req, res, ROOT, rel, SHARED);
  } catch (e) { return send(res, e.status || 500, { error: e.message }); }
};
// run on its own, or mounted by the personal suite server (one port for every personal app)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log("Expense Splitter runs inside the Personal suite: start personal/tray/Start Personal.cmd, then open http://localhost:8780/splitter/");
  process.exit(1);
}
