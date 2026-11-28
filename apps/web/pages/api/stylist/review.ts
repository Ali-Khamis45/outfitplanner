import type { NextApiRequest, NextApiResponse } from "next";
import { readFile, readdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { localRequest } from "../../../lib/personalFit.ts";
import { arabicPhraseWarnings } from "../../../lib/stylist/reasonPolicy.ts";

type Row = { scenario_id: string; attempt: number; reason: string; choice_context?: unknown; prompt_version?: string; language?: string; warnings?: string[]; items?: unknown[] };
type Suggestion = { scenario_id: string; attempt: number; rating: number; rewrite: string; issue: string };
const root = path.join(process.cwd(), "eval", "stylist");
let saves: Promise<unknown> = Promise.resolve();
async function latest(requested?: string, preferDraft = false) {
  const names = (await readdir(path.join(root, "results"), { withFileTypes: true })).filter(d => d.isDirectory() && (!requested || d.name === requested)).map(d => d.name).sort().reverse();
  if (preferDraft && !requested) {
    const withDraft = await Promise.all(names.map(async name => { try { await readFile(path.join(root, "results", name, "claude-draft-ratings.json")); return name; } catch { return null; } }));
    names.sort((a, b) => Number(withDraft.includes(b)) - Number(withDraft.includes(a)));
  }
  for (const name of names) {
    const dir = path.join(root, "results", name);
    try {
      const report = JSON.parse(await readFile(path.join(dir, "report.json"), "utf8"));
      if (!report.completed || report.mode !== "local-model") continue;
      const rows: Row[] = (await readFile(path.join(dir, "reasons.jsonl"), "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line));
      let scenarios;
      try { scenarios = JSON.parse(await readFile(path.join(dir, "scenarios.json"), "utf8")); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; scenarios = (await Promise.all(["scenarios.json", "hard-scenarios.json", "conversation-scenarios.json", "social-scenarios.json"].map(async file => JSON.parse(await readFile(path.join(root, file), "utf8"))))).flat(); }
      let ratings = []; try { ratings = JSON.parse(await readFile(path.join(dir, "ratings.json"), "utf8")); if (!Array.isArray(ratings)) throw new Error("Invalid ratings"); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      let drafts: Suggestion[] = [];
      try {
        const doc = JSON.parse(await readFile(path.join(dir, "claude-draft-ratings.json"), "utf8"));
        if (doc.rater !== "claude-draft" || doc.run !== name || !Array.isArray(doc.drafts)) throw new Error("Invalid draft file");
        drafts = doc.drafts.filter((d: Suggestion) => typeof d.scenario_id === "string" && Number.isInteger(d.attempt) && Number.isInteger(d.rating) && d.rating >= 1 && d.rating <= 5 && typeof d.rewrite === "string" && d.rewrite.length <= 2000 && typeof d.issue === "string" && rows.some(row => row.scenario_id === d.scenario_id && row.attempt === d.attempt));
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      return { name, dir, report, rows: rows.map(row => ({ ...row, warnings: row.warnings ?? (row.language === "arz" ? arabicPhraseWarnings(row.reason) : []), request: scenarios.find((s: { id: string }) => s.id === row.scenario_id)?.message ?? "Unavailable" })), ratings, drafts };
    } catch { /* Ignore incomplete runs. */ }
  }
  return null;
}
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store, private");
  if (process.env.NODE_ENV !== "development" || !localRequest(req) || !["GET", "POST"].includes(req.method ?? "")) return res.status(404).end();
  try {
    const requested = req.method === "POST" && typeof req.body?.run_id === "string" ? req.body.run_id : typeof req.query.run_id === "string" ? req.query.run_id : undefined;
    const run = await latest(requested, req.method === "GET" && req.query.drafts === "1"); if (!run) return res.status(404).json({ error: "No completed local-model run found." });
    if (req.method === "GET") {
      const names = (await readdir(path.join(root, "results"), { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort().reverse();
      const runs = (await Promise.all(names.map(async name => { try {
        const report = JSON.parse(await readFile(path.join(root, "results", name, "report.json"), "utf8"));
        await readFile(path.join(root, "results", name, "reasons.jsonl"), "utf8");
        if (!report.completed || report.mode !== "local-model") return null;
        let has_drafts = false; try { await readFile(path.join(root, "results", name, "claude-draft-ratings.json")); has_drafts = true; } catch { /* no drafts */ }
        return { id: name, has_drafts };
      } catch { return null; } }))).filter(Boolean);
      return res.status(200).json({ run_id: run.name, model: run.report.model, prompt_version: run.report.prompt_version ?? "unknown", rows: run.rows, ratings: run.ratings, drafts: run.drafts, runs });
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) return res.status(400).end();
    const { run_id, scenario_id, attempt, rating, better_wording, accepted_from_draft } = req.body ?? {};
    if (run_id !== run.name || !run.rows.some(row => row.scenario_id === scenario_id && row.attempt === attempt) || !Number.isInteger(rating) || rating < 1 || rating > 5 || typeof better_wording !== "string" || better_wording.length > 2000 || (rating < 5 && !better_wording.trim())) return res.status(400).json({ error: "Invalid rating or run." });
    const selectedRow = run.rows.find(row => row.scenario_id === scenario_id && row.attempt === attempt)!;
    if (selectedRow.choice_context && (!Array.isArray(selectedRow.items) || selectedRow.items.length < 2)) return res.status(400).json({ error: "This attempt has an incomplete outfit and cannot be exported for training." });
    const save = saves.catch(() => {}).then(async () => {
      const current = await latest(run_id);
      if (!current || current.name !== run_id) throw new Error("Run changed");
      const suggestion = current.drafts.find(d => d.scenario_id === scenario_id && d.attempt === attempt);
      if (accepted_from_draft === true && (!suggestion || suggestion.rating !== rating || suggestion.rewrite.trim() !== better_wording.trim())) throw new Error("Draft does not match");
      const row = current.rows.find(row => row.scenario_id === scenario_id && row.attempt === attempt)!;
      const record = { scenario_id, attempt, model: current.report.model, prompt_version: row.prompt_version ?? current.report.prompt_version ?? "unknown", rating, better_wording: better_wording.trim(), rater: "ali", accepted_from_draft: accepted_from_draft === true, timestamp: new Date().toISOString() };
      const ratings = [...current.ratings.filter((r: { scenario_id: string; attempt: number }) => r.scenario_id !== scenario_id || r.attempt !== attempt), record];
      const temporary = path.join(current.dir, `.ratings-${randomUUID()}.tmp`); await writeFile(temporary, JSON.stringify(ratings, null, 2) + "\n", { mode: 0o600 }); await rename(temporary, path.join(current.dir, "ratings.json"));
      return record;
    });
    saves = save;
    return res.status(200).json(await save);
  } catch { return res.status(500).json({ error: "Could not load or save the review." }); }
}
