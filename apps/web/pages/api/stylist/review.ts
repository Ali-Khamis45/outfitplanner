import type { NextApiRequest, NextApiResponse } from "next";
import { readFile, readdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { localRequest } from "../../../lib/personalFit.ts";

type Row = { scenario_id: string; attempt: number; reason: string; items?: unknown[] };
const root = path.join(process.cwd(), "eval", "stylist");
let saves: Promise<unknown> = Promise.resolve();
async function latest(requested?: string) {
  const names = (await readdir(path.join(root, "results"), { withFileTypes: true })).filter(d => d.isDirectory() && (!requested || d.name === requested)).map(d => d.name).sort().reverse();
  for (const name of names) {
    const dir = path.join(root, "results", name);
    try {
      const report = JSON.parse(await readFile(path.join(dir, "report.json"), "utf8"));
      if (!report.completed || report.mode !== "local-model") continue;
      const rows: Row[] = (await readFile(path.join(dir, "reasons.jsonl"), "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line));
      const scenarios = (await Promise.all(["scenarios.json", "hard-scenarios.json", "conversation-scenarios.json", "social-scenarios.json"].map(async file => JSON.parse(await readFile(path.join(root, file), "utf8"))))).flat();
      let ratings = []; try { ratings = JSON.parse(await readFile(path.join(dir, "ratings.json"), "utf8")); } catch { /* New review. */ }
      return { name, dir, report, rows: rows.map(row => ({ ...row, request: scenarios.find((s: { id: string }) => s.id === row.scenario_id)?.message ?? "Unavailable" })), ratings };
    } catch { /* Ignore incomplete runs. */ }
  }
  return null;
}
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store, private");
  if (process.env.NODE_ENV !== "development" || !localRequest(req) || !["GET", "POST"].includes(req.method ?? "")) return res.status(404).end();
  try {
    const requested = req.method === "POST" && typeof req.body?.run_id === "string" ? req.body.run_id : undefined;
    const run = await latest(requested); if (!run) return res.status(404).json({ error: "No completed local-model run found." });
    if (req.method === "GET") return res.status(200).json({ run_id: run.name, model: run.report.model, prompt_version: run.report.prompt_version ?? "unknown", rows: run.rows, ratings: run.ratings });
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) return res.status(400).end();
    const { run_id, scenario_id, attempt, rating, better_wording } = req.body ?? {};
    if (run_id !== run.name || !run.rows.some(row => row.scenario_id === scenario_id && row.attempt === attempt) || !Number.isInteger(rating) || rating < 1 || rating > 5 || typeof better_wording !== "string" || better_wording.length > 2000) return res.status(400).json({ error: "Invalid rating or run." });
    const save = saves.catch(() => {}).then(async () => {
      const current = await latest(run_id);
      if (!current || current.name !== run_id) throw new Error("Run changed");
      const record = { scenario_id, attempt, model: current.report.model, prompt_version: current.report.prompt_version ?? "unknown", rating, better_wording: better_wording.trim(), timestamp: new Date().toISOString() };
      const ratings = [...current.ratings.filter((r: { scenario_id: string; attempt: number }) => r.scenario_id !== scenario_id || r.attempt !== attempt), record];
      const temporary = path.join(current.dir, `.ratings-${randomUUID()}.tmp`); await writeFile(temporary, JSON.stringify(ratings, null, 2) + "\n", { mode: 0o600 }); await rename(temporary, path.join(current.dir, "ratings.json"));
      return record;
    });
    saves = save;
    return res.status(200).json(await save);
  } catch { return res.status(500).json({ error: "Could not load or save the review." }); }
}
