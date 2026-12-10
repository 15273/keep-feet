# Media licenses (AVIVFIT)

All exercise media shipped with the PWA is **properly licensed**. Do **not** copy media from Nutrical, Gym Visual, or other paid libraries.

## Bundled exercise illustrations (default)

| Asset | Path | License | Attribution |
|-------|------|---------|-------------|
| Start/peak SVG pairs for each `anim_key` | `apps/web/public/exercises/*-{start,peak}.svg` | **CC0 1.0** (public domain dedication) | Original geometric illustrations created for AVIVFIT |
| Brand logo | `apps/web/public/icons/logo.svg` | **CC0 1.0** | AVIVFIT |
| App icons | `apps/web/public/icons/icon-192.png`, `icon-512.png` | **CC0 1.0** | AVIVFIT |

In the client UI, credits appear on exercise detail screens and under **אודות וקרדיטים** on the home screen.

## Optional coach import: RepDB / free-exercise-db

Coaches may import a free exercise library via `POST /coach/import/exercises` (JSON + start/peak images).

| Source | License expectation | Required credit (shown in UI) |
|--------|---------------------|-------------------------------|
| RepDB (`repdb.co` / exercise-dataset.com) | Free library with credit | `Exercise data by RepDB (repdb.co)` |
| free-exercise-db | Verify upstream license before import | Show upstream credit string stored on `exercises.credit` |

Imported media is stored in the media bucket; `exercises.source` / `exercises.credit` are persisted and returned on library endpoints.

## Optional: wger.de (CC-BY-SA)

[wger](https://wger.de/) exercise content is generally **CC-BY-SA 4.0**. If you later replace or supplement bundled SVGs with wger images:

1. Prefer the wger API (`/api/v2/exerciseinfo/`) and only download images that list a clear license + author.
2. Store `source='wger'`, `credit='…'` (author + CC-BY-SA 4.0 + link) on each exercise row.
3. Keep share-alike derivatives under CC-BY-SA and list them in this file and the in-app credits screen.

No wger binaries are vendored in this repository by default (keeps the pilot package small and attribution unambiguous).

## Procedural SVG animator (fallback)

`apps/web/src/prototype.js` still includes an original procedural stick-figure animator used when a media key is missing. That code is original AVIVFIT work (same CC0 dedication for the visual output).
