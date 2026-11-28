# Roadmap

Ordered, near-term only. Each sprint's report (`docs/sprint-*/`) holds what was done; this file holds what comes next.

| Order | Sprint | Scope | Status |
| --- | --- | --- | --- |
| 1 | **3.6: size gates** | Full validator (stretch, flips, penetration) on every size file, both bodies, every supported pose; the gates run in the size pipeline. Fixes the waistband-rim stretch and the pants flip overruns at `walk` and `l-hip-60`. Sizes that still fail are withheld from the size picker. Secondary personal avatars regenerated on v5.3 / pants-v3. | Done (merged) |
| 2 | **4A: photo-to-texture producer** | `docs/contracts/garment-texture.md`. | On `sprint-4a`; merges after the real-photo check |
| 3 | **3.7: repeatable shirt hem, L/XL grading, legacy removal** | Rework the grading of the sizes that 3.6 withholds, so they pass the same gates: shoulder and armhole of the L / XL T-shirts (both-arms +90 stretch, +120 shoulder-top folds), waist and front rise of the XL pants (front-waist folds at `l-hip-60`, `walk`). The withheld sizes and their failing gates are listed in `docs/sprint-3/sprint-3.6-report.md`. Makes the shirts' layering envelope (`sizes.GarmentEnvelope`) deterministic in the region it judges, then rebuilds the shirts over pants-v3.1 and checks their UV up angles; until then revision 3.6 layers them over the archived pants-v3 sizes (`docs/sprint-3/pants-v3.1-report.md`). Also removes the legacy `?gen=v5.2` set (`outputs/garments/sizes-v5.2/`, `LEGACY_GENERATION`) and moves the example wardrobe's starter tees to `tshirt-v5.3`. | On `sprint-3.7`, not merged. Done: the repeatable hem envelope (`sizes.ExactEnvelope`), the shirts rebuilt over pants-v3.1 with level stripes, the legacy removal and the starter tees. Not solved: grading. No variant passes its gates while staying a real XL, so the 5 sizes stay withheld (`docs/sprint-3/sprint-3.7-report.md`). |
| 4 | **3.8: L/XL patterns** | Release the 5 withheld sizes (XL pants and XL T-shirt on both bodies, personal L T-shirt) through pattern changes, not grading numbers. Pants: route the extra cloth at the front hip crease, where XL folds at `l-hip-60` and `walk`. T-shirts: reshape the armhole and the sleeve cap as the size grows. Same gates, unchanged. An XL must stay a real XL: its L → XL step stays about the M → L step (`docs/sprint-3/sprint-3.7-report.md`). | Not scheduled |

## Open decisions

- **Pants v3.1** (no knee step): the default bottom since 2026-11-20 (the shirts were the Sprint 3.6 shirts until Sprint 3.7 rebuilt them over pants-v3.1), after the browser check of the heatmap band and the Sprint 3.6 gates (`docs/sprint-3/pants-v3.1-report.md`).
- **`?gen=v5.2`** (tshirt-v5.2 / pants-v2): removed from the web app in Sprint 3.7 (`sprint-3.7`).
- **`sprint-6e-stylist-pipeline`** (Codex): merged into `main` (2026-11-20).
