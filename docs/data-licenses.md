# Data licenses (AVIVFIT)

Open datasets imported into the pilot. Media licenses are also listed in [media-licenses.md](./media-licenses.md).

## Open Exercises Dataset (OED)

| Field | Value |
|-------|--------|
| Source | [laurentwu/open-exercises-dataset](https://github.com/laurentwu/open-exercises-dataset) |
| License | **CC BY 4.0** |
| License URL | https://creativecommons.org/licenses/by/4.0/ |
| What we use | Exercise facts (equipment, muscles, steps/tips), animated WebP |
| Attribution | Open Exercises Dataset by Laurent Wu, CC BY 4.0 |
| Local paths | `apps/api/static/exercises/oed/` (optimized WebP), `apps/web/public/exercises/oed/catalog.json` |
| Modifications | Resized/recompressed WebP for PWA delivery; first-frame stills for `prefers-reduced-motion`; Hebrew names/cues authored for AVIVFIT |

Required credit appears in-app wherever OED media is shown and under **אודות וקרדיטים**.

## Tzameret — מאגר התזונה הלאומי הישראלי

| Field | Value |
|-------|--------|
| Official dataset | [מאגר התזונה הלאומי הישראלי](https://data.gov.il/dataset/nutrition-database) on data.gov.il |
| Publisher | משרד הבריאות (Israel Ministry of Health) |
| Package id | `nutrition-database` |
| CKAN license_id | `other-open` (“Other (Open)”) |
| Portal terms | [תנאי שימוש data.gov.il](https://www.data.gov.il/he/terms-of-use) — worldwide, royalty-free, non-exclusive license to copy, redistribute, modify, and create derivatives (commercial and non-commercial), **with source attribution**, subject to the portal’s prohibited uses (misleading presentation, unlawful use, privacy harm, false endorsement). |
| Resources used | `moh_mitzrachim.csv` (nutrients per 100g), `moh_yehidot_mida.csv` (unit names), `moh_yehidot_mida_lemitzrachim.csv` (grams per unit per food) |
| Local snapshot | `data/tzameret/` (for reproducible imports when direct download is flaky) |
| Import | `node scripts/import-tzameret.mjs` (idempotent; optional `--fetch`) |
| DB source tag | `foods.source = 'tzameret'`, `foods.external_id = smlmitzrach` |

**Attribution (Hebrew):** ערכים תזונתיים ממקור מאגר התזונה הלאומי (צמרת), משרד הבריאות, via data.gov.il.

If a future fetch is blocked or the license on the package changes to a non-open term, do **not** invent nutrient rows. Prefer re-fetch via the CKAN datastore API, or document the blockage and consider **Open Food Facts** (ODbL) for barcode-oriented packaged foods as a complementary source—not a silent substitute for Tzameret’s Israeli food list.

## Seed / prototype foods

The original ~214 Hebrew seed foods (`source` historically `prototype`) remain as central rows. The Tzameret importer **dedupes by normalized Hebrew name** and enriches matching rows with `external_id` / fiber / sugar / sodium / servings when a Tzameret match exists; it inserts only non-matching Tzameret items.
