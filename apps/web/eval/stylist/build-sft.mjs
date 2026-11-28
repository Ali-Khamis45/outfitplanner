import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(fileURLToPath(import.meta.url));
const results = process.env.STYLIST_SFT_RESULTS_DIR ? path.resolve(process.env.STYLIST_SFT_RESULTS_DIR) : path.join(root, "results");
const output = path.join(results, "sft");
const counts = { runs: 0, ali_ratings: 0, train: 0, held_out: 0, skipped_no_target: 0, skipped_missing_context: 0, skipped_missing_attempt: 0 };
const examples = { train: [], held_out: [] };
for (const entry of await readdir(results, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(results, entry.name);
  let ratings, rows;
  try { ratings = JSON.parse(await readFile(path.join(dir, "ratings.json"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") continue; throw error; }
  if (!Array.isArray(ratings)) throw new Error(`Invalid ratings in ${entry.name}`);
  try { rows = (await readFile(path.join(dir, "reasons.jsonl"), "utf8")).split(/\r?\n/).filter(Boolean).map(JSON.parse); }
  catch (error) { if (error.code === "ENOENT") { const missing = ratings.filter(r => r.rater === "ali").length; counts.ali_ratings += missing; counts.skipped_missing_attempt += missing; continue; } throw error; }
  let report;
  try { report = JSON.parse(await readFile(path.join(dir, "report.json"), "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; report = {}; }
  counts.runs++;
  for (const rating of ratings) {
    if (rating.rater !== "ali") continue;
    counts.ali_ratings++;
    const row = rows.find(r => r.scenario_id === rating.scenario_id && r.attempt === rating.attempt);
    if (!row) { counts.skipped_missing_attempt++; continue; }
    const target = typeof rating.better_wording === "string" && rating.better_wording.trim() || (rating.rating === 5 && typeof row.reason === "string" ? row.reason.trim() : "");
    if (!target) { counts.skipped_no_target++; continue; }
    const promptVersion = row.prompt_version ?? report.prompt_version;
    if (!row.choice_context || !Array.isArray(row.choice_context.wardrobe) || !Array.isArray(row.items) || row.items.length < 2 || !Object.hasOwn(row, "weather_note") || !(row.weather_note === null || typeof row.weather_note === "string") || typeof promptVersion !== "string" || !promptVersion.trim() || promptVersion === "unknown") { counts.skipped_missing_context++; continue; }
    const scenarioGroup = rating.scenario_id.replace(/^generated-\d{3}-/, "");
    const split = createHash("sha256").update(scenarioGroup).digest().readUInt32BE(0) % 5 === 0 ? "held_out" : "train";
    const input = { ...row.choice_context, selected_item_ids: row.items.map(item => item.id), weather_note: row.weather_note, prompt_version: promptVersion, ...(row.weather_note_constraint ? { weather_note_constraint: row.weather_note_constraint } : {}) };
    examples[split].push({ messages: [{ role: "user", content: JSON.stringify(input) }, { role: "assistant", content: target }] });
    counts[split]++;
  }
}
await mkdir(output, { recursive: true });
for (const split of ["train", "held_out"]) await writeFile(path.join(output, `${split}.jsonl`), examples[split].map(x => JSON.stringify(x)).join("\n") + (examples[split].length ? "\n" : ""), { mode: 0o600 });
await writeFile(path.join(output, "counts.json"), JSON.stringify(counts, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify(counts, null, 2));
