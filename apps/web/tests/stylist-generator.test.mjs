import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseScenarios } from "../eval/stylist/scoring.ts";
import { scenarioWardrobe } from "../eval/stylist/fixture.ts";
const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../eval/stylist"), root = await mkdtemp(path.join(os.tmpdir(), "stylist-generator-test-"));
try {
  for (const name of ["generate-scenarios.mjs", "scenarios.json"]) await writeFile(path.join(root, name), await readFile(path.join(source, name)));
  const generated = spawnSync(process.execPath, [path.join(root, "generate-scenarios.mjs")], { encoding: "utf8" }); assert.equal(generated.status, 0, generated.stderr);
  const scenarios = JSON.parse(await readFile(path.join(root, "results/generated-scenarios.json"), "utf8"));
  assert.equal(scenarios.length, 300); assert.equal(new Set(scenarios.map(s => s.id)).size, 300);
  assert.equal(scenarios.filter(s => s.language === "arz").length, 150);
  assert.equal(new Set(scenarios.map(s => s.city)).size, 5); assert.equal(new Set(scenarios.map(s => s.date)).size, 300);
  assert.equal(new Set(scenarios.map(s => s.palette.top)).size, 6); assert.equal(new Set(scenarios.filter(s => s.forecast).map(s => s.forecast.condition)).size, 3);
  for (let i = 0; i < 6; i++) for (const scenario of parseScenarios(scenarios.slice(i * 50, i * 50 + 50), true)) {
    const wardrobe = scenarioWardrobe(scenario); assert.ok(wardrobe.items.every(item => item.colors[0].name === (item.category === "bottom" ? scenario.palette.bottom : scenario.palette.top)));
  }
  console.log("PASS 300 reproducible bilingual scenarios, palettes, forecasts and six validated batches");
} finally { await rm(root, { recursive: true, force: true }); }
