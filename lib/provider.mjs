// What the Personal hub may read from this app (docs: personal/hub/README.md): counts and dates only, never names, titles or amounts.
// Read only. `folder` is one profile's data folder; null when there is nothing there. Splitter: how many events.
import { join } from "node:path";
import { readJsonFile } from "../../../shared/node/files.mjs";

export async function overview(folder) {
  const data = await readJsonFile(join(folder, "splitter.json"), null);
  if (!data) return null;
  return { counts: [{ key: "events", n: (data.events || []).length }], due: [] };
}
