# Media licenses (AVIVFIT)

All exercise media shipped with the PWA is **properly licensed**. Do **not** copy media from Nutrical, Gym Visual, MuscleWiki, ExerciseDB, or other paid / unclear-license libraries.

## Bundled exercise illustrations (default CC0)

| Asset | Path | License | Attribution |
|-------|------|---------|-------------|
| Start/peak SVG pairs for each `anim_key` | `apps/web/public/exercises/*-{start,peak}.svg` | **CC0 1.0** (public domain dedication) | Original geometric illustrations created for AVIVFIT |
| Brand logo | `apps/web/public/icons/logo.svg` | **CC0 1.0** | AVIVFIT |
| App icons | `apps/web/public/icons/icon-192.png`, `icon-512.png` | **CC0 1.0** | AVIVFIT |

Used as the fallback animation when no Everkinetic match exists for an exercise.

## Everkinetic motion illustrations (preferred when matched)

| Asset | Path | License | Attribution |
|-------|------|---------|-------------|
| Start/end SVG pairs (relaxation/tension frames) | `apps/web/public/exercises/everkinetic/{id}/{start,end}.svg` | **CC BY-SA 4.0** | Everkinetic — https://github.com/everkinetic/data |
| Catalog | `apps/web/public/exercises/everkinetic/catalog.json` | same (index only) | — |
| NOTICE | `apps/web/public/exercises/everkinetic/NOTICE.md` | — | Full attribution text |

**ShareAlike applies only to these artwork files** (and adaptations of them), not to the AVIVFIT application source code or other assets.

Modifications shipped here: white background removed for transparency; dark fills mapped to `currentColor` for theme tinting.

In the client UI, Everkinetic credit appears under each matched animation and under **אודות וקרדיטים** on the home screen.

## Muscle body map (MIT)

| Asset | Path | License | Attribution |
|-------|------|---------|-------------|
| Anterior/posterior SVG polygons | `apps/web/src/media/body-polygons.ts` | **MIT** | Derived from [react-body-highlighter](https://github.com/giavinh79/react-body-highlighter) v2.0.5 (© GV79) |
| License copy | `apps/web/src/media/BODY_HIGHLIGHTER_LICENSE.txt` | MIT | — |

Primary muscles render in strong red; secondary in light red. Hebrew labels live in `apps/web/src/media/muscle-labels.json`.

## Media provider abstraction

`apps/web/src/media/provider.ts` resolves animation media per exercise:

1. Optional paid/custom override (e.g. MoveKit MP4 via `setExerciseMediaOverride`)
2. Everkinetic catalog (by exercise `code`, then `anim_key`)
3. Bundled CC0 start/peak SVG

UI components call `resolveExerciseMedia` / `exerciseAnimHtml` only — swapping providers does not require UI changes.

## Optional coach import: RepDB / free-exercise-db

Coaches may import a free exercise library via `POST /coach/import/exercises` (JSON + start/peak images).

| Source | License expectation | Required credit (shown in UI) |
|--------|---------------------|-------------------------------|
| RepDB (`repdb.co` / exercise-dataset.com) | Free library with credit | `Exercise data by RepDB (repdb.co)` |
| free-exercise-db | Verify upstream license before import | Show upstream credit string stored on `exercises.credit` |

Imported media is stored in the media bucket; `exercises.source` / `exercises.credit` are persisted and returned on library endpoints.

**Do not** vendor free-exercise-db raster images into this repository without a verified license and credit string.

## Optional: wger.de (CC-BY-SA)

[wger](https://wger.de/) exercise content is generally **CC-BY-SA 4.0**. If you later replace or supplement bundled SVGs with wger images:

1. Prefer the wger API (`/api/v2/exerciseinfo/`) and only download images that list a clear license + author.
2. Store `source='wger'`, `credit='…'` (author + CC-BY-SA 4.0 + link) on each exercise row.
3. Keep share-alike derivatives under CC-BY-SA and list them in this file and the in-app credits screen.

No wger binaries are vendored in this repository by default (keeps the pilot package small and attribution unambiguous).

## Procedural SVG animator (fallback)

`apps/web/src/prototype.js` still includes an original procedural stick-figure animator used when a media key is missing. That code is original AVIVFIT work (same CC0 dedication for the visual output).
