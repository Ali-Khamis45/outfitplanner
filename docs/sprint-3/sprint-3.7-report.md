# Sprint 3.7: repeatable shirt hem, L/XL grading, legacy removal

**Result:**
- **Stripe tilt: fixed.** The T-shirts are rebuilt over pants-v3.1 and their front stripes stay level: every band of every shipped shirt is within 0.3° of horizontal (the Sprint 3.6 shirts reached 0.7° on the neutral body and more on the personal one). The rebuilt shirts are the default.
- **The hem envelope is repeatable.** A shirt built over pants-v3 and over pants-v3.1 comes out byte-for-byte identical (GLB and sidecars).
- **L/XL grading: no size released.** Fourteen grading variants were built and gated. Three pass their gates, and all three are rejected, because they pass only by making the XL close to L. The five sizes stay withheld.
- **Recommended sizes are unchanged** (neutral L / L, personal M / M). No grading change ships.
- **The legacy `?gen=v5.2` set and its lab entry are removed**, and the example wardrobe's starter tees are `tshirt-v5.3`.

Personal results are status only. The stripe images stay local (`outputs/garment-tests/sprint-3.7/uv-tilt-check/`).

## 1. Why the stripes tilted

`fit_sizes.push_over` moves the shirt's hem band outward until its inner surface is 3 mm outside the pants (5 mm at the cloth's mid-surface). Two things made the amount unstable.

| Cause | Detail |
| --- | --- |
| The push was estimated, not measured | need = deficit / max(normal · radial, 1/3), from the nearest pants face. Where that face slants away from the push direction, the division inflates the push up to three times. On one personal S vertex a 4.4 cm deficit became a 10.9 cm push. |
| The envelope was sampled at random | `sizes.GarmentEnvelope` sampled the pants surface, so the nearest face, and its normal, changed with the pants' vertex count and order. Over pants-v3 the largest push was 8.4 cm, over pants-v3.1 10.4 cm, for the same waist and hip geometry. |

A large local push drags the front panel sideways when the panel is flattened, and the stripes tilt with it.

## 2. The fix

- **`sizes.ExactEnvelope`**: exact closest-point distances to the pants' triangles above the body's crotch height. It uses no sampling. Corners and triangles are put in a canonical order first, and "outward" is judged from the region's centre. Pants with the same geometry above the cut therefore give bit-identical distances and normals, whatever their legs, vertex order or face order. A query below the region raises an error instead of answering from the wrong geometry.
- **`fit_sizes._measured_need`**: the push is measured. For each short vertex, a bisection along its radial direction (16 steps, limit 25 cm) finds the smallest push that reaches the required clearance. The slant of the nearest face no longer matters.
- **Revision `3.7`** in `generate_sizes.REVISIONS` turns both on (`"envelope": "exact"`) and layers the shirts over the pants-v3.1 sizes. It is the default revision. Revision `3.6` is kept and points at the archive (`outputs/garments/sizes-3.6/`).
- `panels.absorb_region_islands` (opt-in, on in revision 3.7 only) reassigns small stray islands at the armpit to the surrounding panel. Two grading variants needed it to be cut at all. Base garments do not use it, so they regenerate byte-for-byte.

Tests: `services/garments/tests/test_envelope.py` (6 tests): the closest point matches trimesh; the distance is exact and signed; the same geometry above the cut gives the same envelope after the legs are moved and the vertex and face order shuffled; a query below the region raises; the measured push equals the true distance to clearance.

## 3. Stripes, old against new

Fixture `outputs/wardrobe/test-textures/shirt-v3.png` (horizontal stripes), front render, stripe angle from horizontal per height band (structure tensor over the central 60 % of the shirt's width).

| Shirt (neutral) | Build | Chest | Waist | Upper hem | Hem |
| --- | --- | --- | --- | --- | --- |
| S | 3.6 | −0.07° | −0.03° | +0.23° | −0.40° |
| S | 3.7 | +0.01° | −0.07° | −0.07° | −0.10° |
| M | 3.6 | −0.26° | −0.04° | +0.13° | −0.70° |
| M | 3.7 | −0.13° | −0.08° | −0.08° | −0.18° |
| L | 3.6 | −0.10° | −0.02° | +0.47° | −0.43° |
| L | 3.7 | +0.18° | +0.12° | +0.16° | +0.08° |

Personal S and M: every band within 0.3° (pass). Their 3.6 builds were the worst of the five.

Largest hem push, neutral: S 7.5 → 3.5 cm, M 6.7 → 3.6 cm, L 6.7 → 3.7 cm. No vertex is left short of the clearance.

**Repeatability check.** Neutral S built twice with the final code, once over the archived pants-v3 sizes (`--shirt-envelope sizes-3.6-v3:pants-v3`) and once over pants-v3.1: the GLB (sha256 `85167e58…`) and the correctives sidecar are identical.

## 4. The rebuilt shirts

Neutral, against the body's shoulder gates (both +90 stretch ≤ 8.785; both +120 flips ≤ 123; both +120 self-intersections ≤ 186):

| Size | +90 stretch | +120 flips | +120 self | Deepest penetration | Gates |
| --- | --- | --- | --- | --- | --- |
| S | 7.05 | 18 | 21 | 0 beyond 3 mm | PASS |
| M | 8.64 | 8 | 9 | 0 beyond 3 mm | PASS |
| L | 8.25 | 95 | 139 | 0 beyond 3 mm | PASS |
| XL | 8.81 | 924 | 655 | 0 beyond 3 mm | FAIL, withheld |

Personal: S PASS, M PASS, L FAIL (+90 stretch) and XL FAIL (all three), both withheld. These are the same sizes and the same failing gates as in Sprint 3.6.

Penetration at every pose, on the shipped set (`evaluate_sizes.py`): 11 / 11 PASS.

Layering, every shipped shirt over every shipped pants size of its body, plus the v3.1 base: 15 / 18. All 18 pairs have no containment, no intersecting triangles and no shirt vertex under the pants. Neutral: 12 / 12. The 3 failures are shirt S on the personal body, whose hem overlaps the waistband by less than 3 cm.

**Regression, accepted as a new baseline (2026-11-28).** The overlap of shirt S on the personal body fell from 2.7–2.8 cm (Sprints 3.5 and 3.6) to **2.6–2.7 cm**. Under the rule that the known case must keep its values, that is a regression.
- **Reason:** the old overlap came from the inflated hem push that this sprint removes. The larger push tilted the hem cloth outward and lowered the hem edge; with the measured push the hem sits 0.6 mm higher.
- **Unchanged:** 0 penetration, 0 containment, 0 intersecting triangles, 0 shirt vertices under the pants.
- **New baseline:** 2.6–2.7 cm. Any further drop is a regression.

## 5. Grading experiments

Hooks, used only by experiments (`generate_sizes.py --grading JSON|FILE`; no revision sets them):

| Garment | Keys |
| --- | --- |
| T-shirt | `sizes`, `shoulder_grade_factor`, `sleeve_grade_factor` (`ShirtSpec.shoulder_grade_m`, `sleeve_grade_m`) |
| Pants | `waist_cm`, `hips_cm`, `rules` (`PantsSpec.rule_overrides`) |

**The acceptance rule (2026-11-28):** an XL must still be a real XL. The L → XL step must stay a normal grade step, about the same as M → L. A variant that passes only by moving XL toward L is rejected.

### XL pants (neutral)

Gates: `l-hip-60` flips ≤ 24, `walk` flips ≤ 0, max stretch ≤ 4.0.

| Variant | Change from the XL spec | `l-hip-60` | `walk` | Result |
| --- | --- | --- | --- | --- |
| 3.6 XL | none | 274 | 4 | fail |
| A | waist 107.5 | 236 | 6 | fail |
| B | waist 104, hips 118 | 96 | 2 | fail |
| C | waist 102.5, hips 116.5 | 56 | 2 | fail |
| D | C + thigh ease 0.010 | 28 | 0 | fail |
| E | C + crotch drop 0.035 | 20 | 2 | fail (and `step` stretch) |
| F | waist 101, hips 115.5, thigh ease 0.010 | 15 | 0 | passes on both bodies; **rejected** |
| G | waist 107.5 + waist above hip 0.03 | 149 | 2 | fail (and stretch) |
| H | waist 107.5 + crotch drop 0.035 | 258 | 4 | fail |
| I | waist 107.5 + waist above hip 0.09 | 168 | 2 | fail |

Garment measurements (cm; thigh as ease over the body):

| Size | Waist | Hips | Thigh ease | Inseam |
| --- | --- | --- | --- | --- |
| S | 87.6 | 100.5 | +8.8 | 65.6 |
| M | 99.9 | 110.5 | +13.8 | 65.6 |
| L | 113.3 | 120.5 | +18.8 | 65.6 |
| XL (original spec) | 129.6 | 130.5 | +23.8 | 65.6 |
| XL, variant F | 119.7 | 124.5 | +13.3 | 65.6 |

| Grade step | Waist | Hips | Thigh ease |
| --- | --- | --- | --- |
| S → M | +12.3 | +10.0 | +5.0 |
| M → L | +13.4 | +10.0 | +5.0 |
| L → XL (original) | +16.3 | +10.0 | +5.0 |
| L → XL (variant F) | +6.4 | +4.0 | −5.5 |

Variant F's waist and hip steps are less than half of M → L, and its thigh is tighter than M's. It is an L with a little more waist, so it is rejected. Every variant that keeps a normal step fails `l-hip-60`. The folds sit at the front hip crease of the lifted leg (y 0.85–1.0 m) and at the mid-front crotch: the extra XL cloth has nowhere to go when the hip flexes. Changing the waist, hips, rise or crotch drop does not remove it at XL width.

### L and XL T-shirts

`shoulder_grade_factor` / `sleeve_grade_factor` scale how much the shoulder and sleeve grow per size (1 = ungraded behaviour).

Neutral XL (limits 8.785 / 123 / 186):

| Variant | Shoulder / sleeve factor | +90 stretch | +120 flips | +120 self | Result |
| --- | --- | --- | --- | --- | --- |
| ungraded | 1 / 1 | 8.81 | 924 | 655 | fail |
| A | 0.5 / 0.25 | 7.54 | 76 | 194 | fail (self) |
| C | 0.4 / 0.2 | 8.76 | 74 | 95 | passes; **rejected** |
| E | 0.3 / 0.25 | 6.78 | 41 | 67 | passes; **rejected** |
| B | 0.25 / 0.125 | — | — | — | the back panel cannot be cut |
| D | 0.5 / 0.125 | — | — | — | the back panel cannot be cut |

Garment measurements, neutral (cm; shoulder ease in mm; chest and length are the size's spec):

| Size | Chest | Shoulder width | Shoulder ease | Armhole seam | Length |
| --- | --- | --- | --- | --- | --- |
| S | 101.1 | 43.6 | 12.0 | 93.3 | 51.8 |
| M | 111.1 | 43.6 | 12.0 | 96.1 | 54.4 |
| L | 121.1 | 45.5 | 27.9 | 98.9 | 56.9 |
| XL (original spec) | 131.1 | 45.3 | 43.8 | 104.6 | 59.5 |
| XL, variant A | 131.1 | — | — | 92.8 | 59.5 |
| XL, variant C | 131.1 | 45.7 | 24.7 | 94.4 | 59.5 |
| XL, variant E | 131.1 | 45.6 | 21.5 | 92.6 | 59.5 |

| Grade step | Chest | Length | Armhole seam | Shoulder ease (mm) |
| --- | --- | --- | --- | --- |
| S → M | +10.0 | +2.5 | +2.8 | 0 |
| M → L | +10.0 | +2.5 | +2.8 | +15.9 |
| L → XL (original) | +10.0 | +2.5 | +5.7 | +15.9 |
| L → XL (variant C) | +10.0 | +2.5 | −4.5 | −3.2 |
| L → XL (variant E) | +10.0 | +2.5 | −6.3 | −6.4 |

Chest and length keep their XL values, but the armhole of C and E is smaller than L's, and smaller than M's for E. The variants pass by giving the XL a smaller armhole than L. They are rejected.

Other shirt results:
- **Neutral L** must stay ungraded: with C or E its +90 stretch rises to 94.5 / 42.8, from one sliver triangle below the right armpit.
- **Personal XL** with variant B: fails +90 stretch and +120 flips.
- **Personal L**: fails +90 stretch ungraded, and with B and C.

### Sizes still withheld

| Size | Failing gates |
| --- | --- |
| Pants XL, neutral | `l-hip-60` flips, `walk` flips |
| Pants XL, personal | `l-hip-60` flips, `walk` flips |
| T-shirt XL, neutral | +90 stretch, +120 flips, +120 self-intersections |
| T-shirt XL, personal | +90 stretch, +120 flips, +120 self-intersections |
| T-shirt L, personal | +90 stretch |

**What the experiments say.** Width grading cannot fix these sizes without shrinking them. The pants need cloth routed at the hip crease (a pattern change at the front rise, or a hip corrective solved per size at more keys). The shirts need the armhole and sleeve cap reshaped as they grow, not scaled. Both are pattern work, not grading numbers.

**Recommended sizes.** Unchanged: neutral L (top) / L (bottom), personal M / M. The `.fit.json` files of the rebuilt shirts mark the same sizes as recommended, and no grading override is in the default revision.

## 6. Legacy set and starter tees

- **`?gen=v5.2` removed.** `lib/garment/generation.ts` holds one generation (`v5.3 / pants-v3.1`). `LEGACY_GENERATION`, `parseGeneration` and `generationQuery` are gone. The size routes (`app/api/size-garment/route.ts`, `pages/api/personal-size-garment.ts`) read `outputs/garments/sizes/` only and ignore a `gen` parameter. `/try-on`, `FitControls` and `TryOn` lose their legacy branches and the "legacy, ungated" notice. The avatar lab loses its generation selector.
- **Starter tees.** The three example-wardrobe tees in `lib/wardrobe/schema.ts` use `tshirt-v5.3`. The Stylist eval fixture (`eval/stylist/fixture.ts`) uses `tshirt-v5.3` for its top.
- **Tests updated:** `fit-route`, `generation-merge-browser`, `redesign-regression-browser`, `production-asset-smoke`, `texture-browser` (its legacy mode is removed).
- `outputs/garments/sizes-v5.2/` stays on disk as an archive. `services/garments/tests/test_sizes.py` still checks it when present.

## 7. Files on disk (local, git-ignored)

| Folder | Content |
| --- | --- |
| `outputs/garments/sizes/` | the 3.7 shirts (S, M, L neutral; S, M personal) and the pants-v3.1 sizes, unchanged |
| `outputs/garments/sizes-withheld/` | the 5 withheld sizes (3.7 shirts, 3.6 XL pants) |
| `outputs/garments/sizes-3.6/`, `sizes-3.6-withheld/` | the previous served set, archived |
| `outputs/garments/sizes-3.7-grade-*` | the grading experiments |

The personal manifest is unchanged: it names the recommended size files, and those names are the same.

## 8. Gates

| Gate | Result |
| --- | --- |
| `services/garments` tests (90, including `test_envelope`, the UV up-angle and size-gate tests, on the swapped-in sizes) | 89 pass in the `sprint-3.7` worktree. The 90th, the personal-manifest test, cannot run there (the worktree's `outputs` is a link); it passes from the main checkout, where its files are identical (7 / 7 in `test_personal_fit`). |
| `services/reconstruction` tests | 19 / 19 |
| `tools/collision` tests | 3 / 3 |
| Size gates on the rebuilt shirts | 5 pass and ship; 3 fail and are withheld (section 4) |
| Penetration at every pose, shipped set | 11 / 11 |
| Layering | 15 / 18; the 3 are shirt S on the personal body, overlap 2.6–2.7 cm: a regression from 2.7–2.8 cm, accepted as the new baseline (section 4) |
| Byte-for-byte regeneration | base `tshirt-v5.3` and `pants-basic-v3.1` (GLB and sidecars): identical. Default revision rerun for neutral S: shirt and pants, 6 / 6 files identical to the served ones. Shirt over pants-v3 against over pants-v3.1: identical. |
| Web typecheck, lint, `npm test` | pass |
| Web build (standard, from the main checkout at the sprint commit) | pass |
| Production smoke (`production-asset-smoke.mjs`, `next start`) | pass: assets decode, and `?gen=v5.2` returns the default set |
| Browser tests (Chromium, development server): `generation-merge`, `fitting-room`, `withheld-size`, `redesign-regression`, `redesign-shell`, `redesign`, `stylist-pending`, `try-on` | 8 / 8 pass |
| `texture-browser` | **Known failure, not caused by Sprint 3.7. Owner: Codex.** Accepted for the merge on 2026-11-28. It samples a fixed screen pixel (397, 270) for the red chest logo. Since the fitting-room redesign that pixel is background, and the test fails the same way on `main`'s code. A screenshot of the fixture scene shows the logo upright on the chest and the stripes level; `redesign-regression` checks the same logo and passes. The test's coordinates need updating. |
| `planner-chat-browser` | **Not run; known, not caused by Sprint 3.7. Owner: Codex.** It is outside this sprint's scope (planner and chat are untouched) and needs port 3100, which Codex's server held. Accepted for the merge on 2026-11-28. |

The browser tests address port 3100. Another checkout's server held it, so they were run from temporary copies pointed at port 3111, with no other change.
