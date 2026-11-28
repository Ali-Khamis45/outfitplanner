import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = await mkdtemp(path.join(os.tmpdir(), "stylist-sft-test-"));
const script = fileURLToPath(new URL("../eval/stylist/build-sft.mjs", import.meta.url));
try {
  for (const run of ["one", "two"]) { await mkdir(path.join(root, run)); await writeFile(path.join(root, run, "report.json"), JSON.stringify({ prompt_version: "recorded-v1" })); }
  const context = { language: "arz", occasion: "casual", wardrobe: [{ id: "t", type_ar: "تيشيرت" }] };
  const row = (id, attempt = 1) => ({ scenario_id: id, attempt, reason: "original", choice_context: context, items: [{ id: "t" }, { id: "b" }], weather_note: null, prompt_version: "attempt-v2", weather_note_constraint: { mode: "fixed", value: null } });
  await writeFile(path.join(root, "one", "reasons.jsonl"), [row("same"), row("five"), row("no-target"), { ...row("old"), choice_context: undefined }, { ...row("no-weather"), weather_note: undefined }].map(JSON.stringify).join("\n"));
  await writeFile(path.join(root, "one", "ratings.json"), JSON.stringify([{ scenario_id: "same", attempt: 1, rater: "ali", rating: 2, better_wording: "rewrite" }, { scenario_id: "five", attempt: 1, rater: "ali", rating: 5, better_wording: "" }, { scenario_id: "no-target", attempt: 1, rater: "ali", rating: 3, better_wording: "" }, { scenario_id: "old", attempt: 1, rater: "ali", rating: 5, better_wording: "" }, { scenario_id: "no-weather", attempt: 1, rater: "ali", rating: 5, better_wording: "" }, { scenario_id: "five", attempt: 1, rater: "claude-draft", rating: 5, better_wording: "draft" }]));
  await writeFile(path.join(root, "two", "reasons.jsonl"), JSON.stringify(row("generated-001-same", 2)));
  await writeFile(path.join(root, "two", "ratings.json"), JSON.stringify([{ scenario_id: "generated-001-same", attempt: 2, rater: "ali", rating: 3, better_wording: "another" }]));
  const result = spawnSync(process.execPath, [script], { env: { ...process.env, STYLIST_SFT_RESULTS_DIR: root }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const counts = JSON.parse(result.stdout); assert.equal(counts.ali_ratings, 6); assert.equal(counts.skipped_no_target, 1); assert.equal(counts.skipped_missing_context, 2); assert.equal(counts.train + counts.held_out, 3);
  const read = async name => (await readFile(path.join(root, "sft", name + ".jsonl"), "utf8")).split("\n").filter(Boolean).map(JSON.parse);
  const train = await read("train"), held = await read("held_out"), all = [...train, ...held];
  assert.deepEqual(all.map(x => x.messages[1].content).sort(), ["another", "original", "rewrite"]);
  assert.ok([train, held].some(split => split.some(x => x.messages[1].content === "rewrite") && split.some(x => x.messages[1].content === "another")), "scenario variants must stay in one split across runs");
  assert.deepEqual(JSON.parse(all[0].messages[0].content).selected_item_ids, ["t", "b"]);
  assert.equal(JSON.parse(all[0].messages[0].content).prompt_version, "attempt-v2");
  assert.deepEqual(JSON.parse(all[0].messages[0].content).weather_note_constraint, { mode: "fixed", value: null });
  assert.equal(JSON.parse(all[0].messages[0].content).weather_note, null);
  console.log("PASS confirmed Ali targets, missing-context exclusion and scenario-held-out split");
} finally { await rm(root, { recursive: true, force: true }); }
