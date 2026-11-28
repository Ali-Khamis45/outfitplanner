import assert from "node:assert/strict";
import { mkdtemp, readFile, unlink, writeFile, rmdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { request } from "./local-api.mjs";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(app); process.env.NODE_ENV = "development";
const { default: handler } = await import("../pages/api/stylist/review.ts");
const results = path.join(app, "eval/stylist/results");
const dir = await mkdtemp(path.join(results, "0000-review-drafts-test-")), run_id = path.basename(dir);
try {
  await writeFile(path.join(dir, "report.json"), JSON.stringify({ completed: true, mode: "local-model", model: "test", prompt_version: "test-v1" }));
  await writeFile(path.join(dir, "reasons.jsonl"), [1, 2].map(attempt => JSON.stringify({ scenario_id: "ar-coffee-new", attempt, reason: "مجدين", language: "arz", items: [] })).join("\n") + "\n");
  await writeFile(path.join(dir, "claude-draft-ratings.json"), JSON.stringify({ rater: "claude-draft", run: run_id, drafts: [1, 2].map(attempt => ({ scenario_id: "ar-coffee-new", attempt, rating: 3, rewrite: "اقتراح", issue: "stiff" })) }));
  const before = await request(handler, { method: "GET", query: { run_id } });
  assert.equal(before.code, 200); assert.ok(before.body.runs.some(run => run.id === run_id && run.has_drafts)); assert.equal(before.body.drafts.length, 2); assert.deepEqual(before.body.ratings, []); assert.deepEqual(before.body.rows[0].warnings, ["مجدين"]);
  await assert.rejects(readFile(path.join(dir, "ratings.json")), { code: "ENOENT" }, "reading a draft must never create ratings or training data");
  const missingWording = await request(handler, { body: { run_id, scenario_id: "ar-coffee-new", attempt: 1, rating: 3, better_wording: "", accepted_from_draft: false } });
  assert.equal(missingWording.code, 400, "ratings below 5 need an SFT target");
  const accepted = await request(handler, { body: { run_id, scenario_id: "ar-coffee-new", attempt: 1, rating: 3, better_wording: "اقتراح", accepted_from_draft: true } });
  assert.equal(accepted.code, 200); assert.equal(accepted.body.rater, "ali"); assert.equal(accepted.body.accepted_from_draft, true);
  const forged = await request(handler, { body: { run_id, scenario_id: "ar-coffee-new", attempt: 2, rating: 5, better_wording: "اقتراح", accepted_from_draft: true } });
  assert.notEqual(forged.code, 200, "a changed draft cannot be marked accepted");
  const own = await request(handler, { body: { run_id, scenario_id: "ar-coffee-new", attempt: 2, rating: 5, better_wording: "تعبيري", accepted_from_draft: false } });
  assert.equal(own.code, 200); assert.equal(own.body.rater, "ali"); assert.equal(own.body.accepted_from_draft, false);
  const saved = JSON.parse(await readFile(path.join(dir, "ratings.json"), "utf8")); assert.equal(saved.length, 2); assert.ok(saved.every(row => row.rater === "ali"));
  assert.equal((await request(handler, { method: "GET", query: { run_id }, remoteAddress: "192.0.2.4" })).code, 404);
  console.log("PASS draft suggestions stay separate until Ali confirms, with verified provenance and local-only access");
} finally {
  for (const name of ["report.json", "reasons.jsonl", "claude-draft-ratings.json", "ratings.json"]) { try { await unlink(path.join(dir, name)); } catch (error) { if (error.code !== "ENOENT") throw error; } }
  await rmdir(dir);
}
