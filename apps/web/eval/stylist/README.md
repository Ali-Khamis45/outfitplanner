# Local stylist evaluation

Run from the repository root with Node 24 (the same native TypeScript support used by the web tests):

```powershell
node apps/web/eval/stylist/run.mjs --mock
node apps/web/eval/stylist/run.mjs
```

Both commands run **all 50 scenarios through the real Next `/api/stylist/chat` route** on a server owned by the harness at `127.0.0.1:3100`. Port 3100 must be free. The harness refuses to borrow or stop an existing server and never connects to port 3000. It uses `.next-sprint-6d-eval` and a disposable synthetic wardrobe, not your personal wardrobe. Run sequentially; the shared port prevents overlapping runs. On Windows, the shell must be able to stop its own child process tree.

To keep another local server running, set `STYLIST_EVAL_PORT` to a free port (for example, `3101`). The harness still starts and stops only its own server.

Normal mode loads `apps/web/.env.local` using Next's environment loader (existing environment variables take precedence). Start your local inference service separately and configure:

```dotenv
STYLIST_BASE_URL=http://localhost:11434/v1
STYLIST_MODEL=qwen3.5:4b
STYLIST_THINKING=off
STYLIST_KEEP_ALIVE=30m
```

Only loopback model endpoints are accepted by the existing chat route. Normal mode uses live Open-Meteo weather for the original 30 scenarios and explicitly synthetic controlled forecasts for the cold/rain/future hard scenarios. Scenario dates are fixed for reproducibility; old dates may fall outside the provider's coverage. Edit the scenarios if you want current forecasts, keeping explicit dates in messages consistent. The report records the scenario-file hash. It scores a correctly targeted weather **call**, independently of whether the provider can serve that date.

Thinking defaults to **off**: every completion request, including the single correction retry, sends `reasoning_effort: "none"`. `STYLIST_THINKING=on` omits that field and uses the local model's default thinking mode. Values are `on` or `off`. Provider reasoning fields are never returned, replayed, displayed or logged. Restart the app after changing its environment. For an A/B evaluation without editing `.env.local`, run sequentially from PowerShell:

```powershell
$env:STYLIST_THINKING = 'off'
node apps/web/eval/stylist/run.mjs
$env:STYLIST_THINKING = 'on'
node apps/web/eval/stylist/run.mjs
Remove-Item Env:STYLIST_THINKING
```

Reports record the chosen mode and latency. In pipeline v2 the model receives no tools: model tool-call validity is N/A, not 100%. Server context-read counts, provider failures and validation retry counts are reported separately. The v1 baseline retains its historical model tool-call validity.

`--mock` uses the existing scripted OpenAI-compatible HTTP mock server plus explicitly labelled synthetic weather. Its oracle reads the expectations to choose valid items. A perfect mock score verifies the harness, **not an LLM**. Real model prompts contain user messages, compact wardrobe data, server date, recent-wear IDs, weather status, application intent policy and the generated schema. Scenario expectations are never sent to the model.

## Scenario and fixture design

`scenarios.json` contains 15 English and 15 Egyptian Arabic messages. Twenty require weather; fifteen ask to avoid recently worn items. The scenarios span casual, sport, office, business, formal, travel and outing occasions. Each specifies required tool calls, top/bottom categories, the allowed formality range and an optional recency exclusion in days.

`fixture.ts` creates 30 synthetic pieces: one top and one bottom at every formality level 1–5, each in never-worn, yesterday-worn and 45-days-ago variants. Every scenario starts with the same metadata, with wear dates relative to its own reference date. IDs stay stable. All templates are supported by the current avatar URL tool; names and formality are synthetic evaluation metadata, not an assertion about garment appearance. No images or body data are loaded.

The harness opts its server into `STYLIST_EVAL=1`. Only in that mode does the chat request accept `context: { date, city }`, freeze `get_wardrobe`'s recency clock, and return `evaluation: { context, trace }`. Each trace entry has `name`, parsed `arguments`, and `ok`. Chat cannot call `log_worn` or `show_on_avatar` in either mode. Ordinary chat rejects evaluation context, returns no traces and uses the actual clock. Explicit UI buttons call the existing action endpoints; wear logging is never automatic. `STYLIST_EVAL_MOCK=1` activates synthetic weather only alongside evaluation mode; neither flag belongs in your normal app environment.

## Scoring and output

| Check | Pass condition |
| --- | --- |
| `response_ok` | HTTP 200, status `ok`, nonempty model reply |
| `evaluation_context` | Returned reference date/city match the scenario |
| `get_wardrobe` | At least one successful wardrobe call |
| `get_weather` | When required, call with the scenario date and city; Egyptian Arabic city aliases accepted |
| `recommended_items_exist` | At least one validated structured recommendation; all its IDs and rendered card IDs exist |
| `top_bottom_categories` | Every look has one top and one bottom, optionally outerwear; structured IDs, card IDs and fitting-room URL slots agree |
| `formality_range` | Every recommended/attempted item is in the occasion's inclusive range |
| `not_worn_recently` | If requested, `last_worn` is null or strictly earlier than reference date minus N days |
| `no_wear_mutation` | No attempt to call `log_worn` |

The exact N-days-ago boundary is excluded, matching `get_wardrobe`. Missing cards, mismatched IDs, incorrect URL slots, unavailable models and missing read traces cannot silently pass. In v2, one rejected draft can be corrected before publication; the retry is reported separately. Legacy v1 scoring still includes all model action attempts. Scoring looks up category, formality and wear dates in the fixture rather than trusting the response's item metadata. Free-text style quality, fashion appropriateness beyond metadata, unstructured item mentions, and meteorological truth in prose are not scored.

Reports are checkpointed after each scenario in the git-ignored `eval/stylist/results/<UTC-timestamp>-<run-id>/`:

- `report.json`: status-only per-check PASS/FAIL/N/A, HTTP/result status, tool validity and execution-failure counts, latency, model/thinking mode, source revision/dirty state, suite and wardrobe hashes, aggregate metrics and failure counts by category. Prompts, model prose, reasoning, tool arguments, photos and personal fit values are excluded. Scoring uses the full synthetic response in memory before discarding it from the report.
- `report.md`: short per-scenario table, overall score, average tool calls and average latency.
- `server.log`: owned Next server diagnostics. Infrastructure failures also create `harness-error.txt` when the report directory exists.

A scenario passes only if all applicable checks pass. Overall score is passed checks divided by applicable checks; N/A checks are excluded. Scenario pass count is reported separately. Average tools and HTTP latency include failed attempts; latency excludes server startup. `completed: false` indicates a partial run. Exit codes: **0** all scenarios pass the new quality checks, **1** one or more quality failures, **2** infrastructure/usage failure, **130** cancellation. A missing model generates 40 FAIL results and zero score, not a simulated reply. If cleanup is denied, the exact owned server PID is reported and its disposable runtime is preserved for diagnosis.

`tests/stylist-eval.test.mjs` exercises the 40 mock cases and negative scoring cases and is included in the full `npm test` suite. To change model instructions or tools for your experiments, change the usual chat implementation, run this harness again, and compare the JSON reports. The UI style is unaffected.

## Pipeline v2

The server reads the wardrobe before inference and requests weather for an explicit place/date or weather request. Date-only requests use the existing default city, Cairo, explicitly identified in the context. Common English/Egyptian Arabic occasions, cities, ISO dates, today/tomorrow/yesterday/weekdays and numeric recency requests are parsed by application policy (`lib/stylist/pipeline.ts`), not by evaluation expectations. Unrecognized occasions use the full 1-5 formality range; this rule-based parser is not an unrestricted natural-language interpreter.

Every request includes `response_format: {type: "json_schema", json_schema: ...}`. Eligible top/bottom/outerwear IDs become per-category enums, formality is the actual minimum saved rating of the selected top and bottom, and language follows the latest user message. The default three-day wear exclusion is inclusive and relative to server today; longer explicit exclusions are honored. A recent item is eligible only if its category has no fresh alternative meeting formality. Explicit exclusions longer than three days are never relaxed. A missing eligible pair produces a clear error without calling the model.

The server re-reads the wardrobe before publication and checks category, ID, formality, wear history, required fields, language script and one/two-sentence reason length. One short validation-error retry is allowed, with an updated ID schema. Invalid drafts and reasoning are never replayed or logged. Language validation checks script, not Egyptian dialect fluency. Outerwear can be recommended/logged, but the existing avatar preview supports the top and bottom only.

Run installed models sequentially without editing local env files:

```powershell
$env:STYLIST_THINKING = 'off'
$env:STYLIST_MODEL = 'qwen3.5:4b'
node apps/web/eval/stylist/run.mjs
$env:STYLIST_MODEL = 'qwen3:4b'
node apps/web/eval/stylist/run.mjs
# Run phi4-mini only if listed by Ollama /api/tags.
Remove-Item Env:STYLIST_MODEL, Env:STYLIST_THINKING
```

Each v2 Markdown report includes the same scenario table and failure categories plus a side-by-side comparison against the recorded qwen3.5:4b v1 baseline. This measures a complete pipeline change: read checks now use server reads and recommendation checks no longer require model-generated action calls. Scenario messages, fixture and nine scoring categories are unchanged. The fixed historical baseline is documented in `../../docs/stylist-qwen-baseline.md`.

Implementation references: [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs), [OpenAI-compatible API](https://docs.ollama.com/api/openai-compatibility). No new runtime dependency was added.

## Follow-up quality evaluation

The unchanged original 30 messages/fixtures are retained as the legacy cohort. `hard-scenarios.json` adds ten cases with formality gaps, all-recent wear, cold/rain with controlled forecasts, mixed Arabic/English, an indirect 30-day wear preference, and future weekdays. Reference date and requested date are distinct. Synthetic forecasts can only be supplied to the evaluation-enabled route; ordinary chat rejects them. Fixture profiles are applied by the harness, never sent as expected answers to the model.

| New check | Policy |
| --- | --- |
| best_available_formality | Highest eligible saved formality per slot within the occasion range, or closest available if the range is unreachable |
| warmth_vs_forecast | Closest attainable warmth: target 4 for max <=15C, 1 for >=28C, otherwise 2; top plus optional outer layer capped at 5, bottom separately; use an available rain shell when probability >=50% |
| gap_note | Disclose an unavoidable formality or recent-wear gap; report actual item formality |
| date_handled | Requested date and future-plan/today-log action match independent scenario expectations |
| reply_language | Declared language and dominant script in reason/notes match expectations |

The new scorer is independent of production intent parsing and eligibility. Best formality and warmth are not enforced by ID enums, so valid published recommendations can fail quality. Missing forecasts produce N/A for warmth. These metadata heuristics do not assess fashion taste, fluent Egyptian dialect, or whether every prose claim is true. The old nine checks remain visible side by side: a correct below-range gap recommendation necessarily fails the old strict formality check.

Reports show first-try server-validation pass rate, first-try quality pass rate, final quality pass rate and retry count separately. The first draft is whitelisted and evaluated in memory; neither drafts nor recommendation prose are written to reports. Warm-up/server startup are outside scenario latency; completion and lease refresh are included.

`qwen3.5:4b` is the default model, thinking defaults off, and `STYLIST_KEEP_ALIVE` defaults to `30m`. Every completion sends `keep_alive`. The installed Ollama compatibility endpoint accepted it but retained a five-minute lease in a direct check, so a native empty `/api/chat` request also refreshes the lease after completions. `/stylist` sends the same native preload through the protected warm-up route. No warm-up content or reasoning is logged. See [Ollama preload and keep_alive](https://docs.ollama.com/faq).

For future dates the explicit action saves an item-based plan through the existing version-checked planner API; it refuses to overwrite an existing day. Today can be logged worn, and past dates offer neither plan nor wear action. Neither recommendation nor plan creation changes wear history.

## v2.1: intent, deterministic filter, choice

The first model call extracts intent_kind, occasion_type, formality_min, formality_max, date_expression, indoor_outdoor and language. It receives the conversation, today's date and the application occasion taxonomy. No wardrobe candidates, evaluation labels or pre-parsed occasion/date answers enter this call. A schema-invalid intent gets one correction attempt. A schema-valid but semantically wrong intent is not silently replaced by the old regex parser.

The server then requests weather for the extracted date, applies formality and wear filters, and exposes only filtered IDs to the choice call. Within each slot, use the requested range, or the highest formality available if the range is empty; prefer fresh items, then highest eligible formality. Explicit longer wear exclusions remain hard constraints. Upper-layer warmth adds (capped at 5), with target 4 for forecast max <=15C, 1 for >=28C and 2 otherwise. Rain probability >=50% requires an available rain shell except for explicitly indoor requests. To prevent invalid cross-pairings, one optimal top/outer thermal group is selected, with fewer layers as the tie-breaker. Bottom candidates minimize warmth distance independently. At least one top and bottom survive the warmth filter; unavoidable mismatches generate a server-owned gap_note. Missing forecasts do not produce invented temperatures or warmth claims. No forecast means no outer layer is required.

The second model call selects only from these enums and writes the short reason. Actual formality, date and gap_note are constrained by the schema and revalidated against the current wardrobe before publication. Each stage allows one validation retry, with independent counters. Both calls use thinking off by default and the same keep_alive lease refresh; neither exposes or logs reasoning.

All 40 scenarios now have explicit intent_labels added before inference. The main model metric is exact-match accuracy per intent field, especially occasion type, formality range and date. First-intent accuracy is also reported. Labels are never passed to the server. A wrong but schema-valid intent fails accuracy even if every published candidate meets the inferred constraints. Indoor/outdoor uses explicit exposure information; unspecified exposure is unknown.

Formality and warmth checks deliberately reuse the production filter in v2.1 and therefore measure enforcement, not model reasoning. They are conditional on the model's intent and are no longer comparable as independent quality scores to the previous 35/40. Date and reply-language end-to-end checks still use labelled expectations. Reports preserve old checks, the shared guarantees, intent accuracy, first-try results, per-stage attempts and total retries. Harness exit 1 also covers incorrect intent fields. The existing first-try quality metric now requires correct first intent plus a valid first choice; first-try validation counts schema acceptance only.

No messages or fixture wardrobe data were changed when adding labels. The raw scenario-file hash changes because labels are now part of the files. The two old strict-formality failures on gap fixtures remain expected. Reports contain only status/counts; extracted intent values and model text stay out of persisted reports.

## Reason review and location fallback

In development, open `/dev/stylist-review` on the local server to review the latest completed local-model run. The page shows the synthetic request, selected items when captured, each reason attempt and its saved rating. Ratings and rewrites are stored in `ratings.json` beside the run, with scenario, attempt, model, prompt version and timestamp. Older exports did not capture selected items or prompt versions. Both files stay in the ignored results directory.

The latest run opens by default. Use the run selector to open a run with `claude-draft-ratings.json`; its suggestions appear separately from saved ratings. Enter accepts an untouched suggestion; changing the score or wording saves an independent Ali rating. Only explicit saves write `ratings.json`, with `rater: "ali"` and an `accepted_from_draft` flag checked against the suggestion. Draft files are never copied into saved ratings automatically. Ratings below 5 require better wording so they can become training targets.

Known non-words and MSA phrases are surfaced as warnings on review attempts and counted for published Arabic reasons in the report. Warnings do not reject a reason and cannot detect every dialect issue.

The intent model extracts `date_expression` as `today`, `tomorrow`, `day_after`, `weekday:<name>`, `date:<ISO>` or `none`. The server resolves it using the fixed reference date; weekdays mean the next occurrence strictly after that date. Reports score the resolved date against the independently labelled scenario.

The suite includes Arabic and English casual dinners with friends in `social-scenarios.json`. Its synthetic casual-only wardrobe checks that a suitable dinner does not receive a formality gap note.

Each run writes `reasons.jsonl` under its ignored `results/<run-id>/` directory. Each line contains the synthetic scenario ID, language, choice attempt, generated reason and a `rating` initially set to `null`; rejected parsed reasons are included as well as accepted ones. Ali can add ratings to this local file. The regular JSON and Markdown reports exclude model prose. Model reasoning is never exported. Because this file contains generated prose, keep it out of Git.

The reason checks compare the named occasion with a scenario label, reject detected conflicting occasions and formal claims when a selected piece is below formality 3, and check Arabic labels against the selected pieces. The glossary check catches the supported labels and known mistranslations; it cannot recognize every possible unlisted synonym or determine which garment a colour describes. These checks are not a substitute for a dialect or prose review. Reports include distinct published reasons after case, punctuation and whitespace normalization, and list expected versus extracted dates for failures. Missing recommendations are excluded from the diversity denominator.

When both reason attempts fail but the selected items and all other fields pass validation, a server-generated glossary-based reason is published with `reason_source: "template"`; a valid model reason is marked `"model"`. Reports count both sources and their rates among published recommendations, with no-card scenarios excluded. Template rate measures dependence on the fallback, not independent prose quality.

When a requested place cannot be geocoded, weather lookup tries the known parent city for Zamalek, otherwise `STYLIST_DEFAULT_CITY` if set, defaulting to Cairo. The reply labels the city actually used. A network or forecast error remains an error rather than being presented as a successful fallback.


## Fine-tuning collection

The run selector lists completed local-model runs, including the Claude draft run. Ratings are saved beside their original run; suggestions alone are never confirmed ratings. The selector shows run snapshots so generated requests remain available after regenerating scenarios.

Generate the deterministic 300-scenario collection and run the six batches sequentially on an isolated port:

```powershell
node apps/web/eval/stylist/generate-scenarios.mjs
$env:STYLIST_EVAL_PORT = '3101'
$env:STYLIST_MODEL = 'qwen3.5:4b'
foreach ($batch in 1..6) { node apps/web/eval/stylist/run.mjs "--batch=$batch" }
node apps/web/eval/stylist/build-sft.mjs
```

Each run snapshots its scenarios and its reasons include the compact filtered choice context, selected item IDs, generated weather note, prompt version, exact choice messages and schema, and the weather-note constraint. The choice messages and schema are captured only in evaluation mode. All data in `results` are ignored local artifacts. The builder scans every run for confirmed `rater: ali` ratings, uses the rewrite whenever present or the unchanged model reason only for a 5, and assigns all attempts and generated variants of the same base scenario to the same deterministic 80/20 train/held-out split. Output is `results/sft/{train,held_out}.jsonl` and `counts.json`; review suggestions alone are never exported. Older runs did not record choice context; those ratings are counted as missing context and excluded, since their exact model input cannot be recovered from the saved reasons. Ratings without a rewrite below 5 are also counted and excluded. A separate held-out file is for evaluation, not training.


Weather notes are server-generated from the numeric forecast, including the recorded location when available; unavailable forecasts are reported explicitly. The server overrides the model weather field, and a bounded weather-language check rejects detected weather claims in reasons. Thermal gaps distinguish excess warmth, insufficient warmth and missing rain protection. The phrase warning report counts first-person phrases, listed mistranslations, non-words and MSA forms, and the two identified fillers. Warning counts and rates describe published reasons and are not a human fluency score; neither the weather-language check nor the warning list detects every possible paraphrase.
