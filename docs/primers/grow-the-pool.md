# Primer: grow the v2 object pool (run locally)

Handoff for a **local** Claude Code session (or a human). It has to run locally because
it needs `MetObjects.csv` (~300 MB) and live calls to the Met API, and neither fits in a
cloud session. Read [`AGENTS.md`](../../AGENTS.md) first; this primer assumes it.

## Kickoff prompt (paste into a local session)

> Read `AGENTS.md` and `docs/primers/grow-the-pool.md`, then grow the v2 object pool as
> the primer describes. `MetObjects.csv` is at the repo root. Keep `seed-objects.json`
> byte-identical. Work on a new branch, run every check in the primer's "Done when"
> list, and open a PR that reports the before/after zone counts.

---

## Why

Daily selection v2 balances 8 world zones, but the pool (`scripts/pool-v2.json`, 194
objects) is thin where it matters:

| Zone | Objects now | Target |
|---|---|---|
| middle-east-north-africa | 56 | keep ≤ 20% of pool |
| south-central-asia | 35 | 60+ |
| western-europe | 35 | keep ≤ 20% of pool |
| americas | 20 | 60+ |
| southern-eastern-europe | 18 | 40+ |
| sub-saharan-africa | 13 | 50+ |
| **east-southeast-asia** | **9** | **80+** |
| **oceania** | **8** | **40+** |

Small zones hit the 14-day cooldown, so they appear less than their target share. China,
Japan and Korea are nearly absent because `scripts/curate-seed-list.ts` keeps only rows
with a non-empty `Country`, and most Asian Art records leave `Country` empty. The place
is in `Culture` ("China", "Japan", "Korea") instead. The current filters also require
`Is Highlight`, which caps the whole funnel at 706 candidates.

Overall target: **600–1,000 objects, no zone above ~20%, every zone at or above the
targets above.**

## ⚠️ Invariants that bite

1. **v1 is frozen, and it reads the same input you're about to change.**
   `scripts/geocode-and-finalize.ts` builds *both* `public/data/seed-objects.json` (v1)
   and `scripts/pool-v2.json` from `scripts/candidates.json`. If the curate step rewrites
   `candidates.json`, the v1 list changes, and so does every pre-2026-12-15 daily game.
   **First step:** freeze v1's input. Rename the current file to
   `scripts/candidates-v1.json`, point the v1 path at it, and have the new curate step
   write `scripts/candidates-v2.json` for the pool path only. Prove it with
   `git diff --exit-code public/data/seed-objects.json` after every pipeline run. The
   golden test in `src/lib/daily-selection.test.ts` also guards it.
2. **Published schedule days never change.** `public/data/daily-v2.json` maps dates to
   objects; `npm run schedule` only appends. A bigger pool only reaches newly planned
   days, so you need a way to re-plan future days (next section).
3. **Don't hand-edit generated files** (`seed-objects.json`, `pool-v2.json`,
   `daily-v2.json` days that are live). Change the pipeline and regenerate.
4. **Pool objects keep their fields**: `objectID, lat, lng, difficulty, notes, scaleKm,
   zone, country`. The schedule copies `objectID … scaleKm` into `daily-v2.json`.

## Re-planning the schedule

The builder (`scripts/build-daily-schedule.ts`) has only `--through`. Add
`--replan-from YYYY-MM-DD`: keep days before that date, drop the rest, and plan forward
from there with the new pool. Guard it:

- **Before launch** (today < `SELECTION_V2_START`, 2026-12-15): `--replan-from
  2026-12-15` is fine. No one has played a v2 day yet.
- **After launch:** refuse any date earlier than today + 7. Players' browsers may cache
  `daily-v2.json`, and two players on the same day must see the same objects. A week's
  margin covers caching. Keep the guard in the script, not just in docs.

Cooldowns read the kept days as history, so the re-planned days stay valid.
`src/lib/daily-schedule.test.ts` covers the planner; add a test for the re-plan guard.

## Steps

### 0. Setup
```bash
git checkout main && git pull && git checkout -b grow-pool
npm ci                                   # .npmrc blocks install scripts; that's intended
# MetObjects.csv: github.com/metmuseum/openaccess (Git LFS). Put it at the repo root;
# it's gitignored. Note its commit/date in the PR for reproducibility.
```

### 1. Freeze v1 input (see invariant 1). Run the pipeline. `seed-objects.json` must not change.

### 2. Widen `curate-seed-list.ts` → `candidates-v2.json`
- Keep: `Is Public Domain === "True"`.
- Drop the `Is Highlight` requirement. Accept rows with *any* usable place: `City`,
  `State`, `Region`, `Subregion`, `Country`, or a `Culture` you can map.
- Prefer `Geography Type` values meaning origin ("Made in", "From", "Excavated at",
  "Found"…). Tabulate the real values first (`Geography Type` counts) and decide; skip
  ones like "Published in"/"Retailed by".
- Carry more columns into candidates: `Culture, Period, Dynasty, Geography Type, State,
  Subregion, Classification, Object Name, Department, Is Highlight` (the last as a
  ranking signal, not a filter).
- Print a report: rows read, kept, and kept per department.
- CSV quirks: header has a BOM (already stripped); multi-values use `|`. The committed
  sample `scripts/candidates-filtered.csv` fails `csv-parse` with `trim: true`
  (`CSV_NON_TRIMABLE_CHAR_AFTER_CLOSING_QUOTE`, in v6 and v7 alike). If the real file
  does too, try `relax_quotes`, or drop `trim` and trim fields yourself.

### 3. Geocode from `Culture` as well (`geocode-and-finalize.ts`, v2 path only)
- Resolution order: city → region → **culture** → country. Add a `CULTURE_COORDS`
  table: Chinese → the central plains (Luoyang/Kaifeng area), Japanese → Kyoto/Nara,
  Korean → Gyeongju/Seoul, Tibetan → Lhasa, Javanese → central Java, etc. Pick the
  historical heartland, not the modern centroid (China's centroid is in Gansu).
- Mark the resolution (`city | region | culture | country`) in `notes`.
- **Imprecise answers need forgiving scoring.** Culture- and country-level answers get a
  `scaleKm` floor (e.g. ≥ 1500) via the existing `SCALE_OVERRIDES` mechanism or a
  resolution-based floor. A rough pin shouldn't be judged at Paris precision.
- Watch ambiguity: "Chinese, for export market" or "Japanese, made in China"; tags like
  "possibly"/"probably" lower confidence. Skip when unsure.

### 4. Filter for gameplay (`isGameplayRelevant` + new rules)
- Keep the existing exclusions (Libraries, American Wing furniture, European
  instruments, London/Paris decorative arts).
- New: skip classifications that make poor guessing (prints/photographs of Western
  subjects, textile fragments, coins with no imagery?). Decide from the data and say why
  in the PR.
- Cap stacked answers: at most ~6 objects per exact coordinate (16 sit on Thebes today).

### 5. Verify images with the Met API, cached
- Public domain doesn't mean an image exists. For each surviving candidate, fetch
  `https://collectionapi.metmuseum.org/public/collection/v1/objects/{id}` and keep it
  only if `primaryImageSmall` is non-empty.
- **Rate limit: stay well under 80 req/s** (the API's documented limit); ~10/s with
  retry and backoff on 429.
- Cache responses in `scripts/.cache/met-objects/` (add it to `.gitignore`) so re-runs
  are free and reproducible. Expect thousands of calls on the first run.

### 6. Balance and size
- Per-zone caps (no zone > ~20% of the pool), then the existing per-country caps.
- Rank within a zone by: `Is Highlight` first, then city > region > culture > country
  resolution, then has-image. Take the top N per zone.
- Print the zone table (before/after) like the one above.

### 7. Review before it ships (strongly recommended)
Hand review is what makes answers trustworthy. Generate `scripts/review.html` (gitignored),
a contact sheet grouped by zone: thumbnail, title, date, culture, the answer pin on a
small static map, and a reject/keep toggle that exports `curation-overrides.json`
(committed; the pipeline applies it). Even a 20-minute skim per zone catches mis-geocodes.

### 8. Re-plan and verify
```bash
npx tsx scripts/curate-seed-list.ts
npx tsx scripts/geocode-and-finalize.ts
git diff --exit-code public/data/seed-objects.json     # v1 must be untouched
npm run schedule -- --replan-from 2026-12-15             # or ≥ today+7 after launch
npm run lint && npx tsc -b && npm test && npm run build && npm run test:e2e
```

## Done when
- [ ] `seed-objects.json` byte-identical; v1 golden test passes.
- [ ] Pool is 600–1,000 objects; every zone meets its target; none above ~20%.
- [ ] Every pool object has a verified image (cached API check).
- [ ] Culture/country-level answers have the scale floor.
- [ ] `--replan-from` exists, with the today+7 guard after launch and a unit test.
- [ ] `daily-v2.json` re-planned; no published day changed (check with a script that
      compares days before the re-plan date).
- [ ] All checks pass (lint, types, unit, build, e2e).
- [ ] PR includes: CSV source/date, the zone table before/after, `Geography Type` and
      classification decisions, and 20 random new answers spot-checked against the Met
      website.

## Out of scope (separate follow-ups)
- Snapshotting Met metadata into the schedule so play doesn't depend on the Met API
  (ROADMAP Phase 1).
- Site-specific coordinates for famous sites (Deir el-Bahri, not "Thebes").
- Other museums' collections (ROADMAP Phase 6).
