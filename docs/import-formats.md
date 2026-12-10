# AVIVFIT import formats (Phase 2)

Sample files live in `docs/samples/`. Excel workbooks should be exported to CSV (UTF-8) before upload; the API accepts `.csv` / `.tsv` text. Column headers are case-insensitive.

## M7 — Exercise library (`exercises.json` + images)

Supports **RepDB** and **free-exercise-db** style JSON.

1. Upload `exercises.json` (array, or `{ "exercises": [...] }`).
2. Upload the images folder (multipart files). Paths in `images` are matched by relative path or basename.
3. Start + peak images are stored and flipped in the UI; credit **Exercise data by RepDB (repdb.co)** is shown wherever media appears.

Endpoint: `POST /coach/import/exercises` (multipart: `exercises` JSON file + image files).

## M10 — Program CSV

Example: `docs/samples/program-import.example.csv`

| Column | Required | Notes |
|--------|----------|-------|
| `day_label` | yes | Groups exercises into program days (e. gén. `היום · ג׳`) |
| `exercise_code` | one of | Matches `exercises.code` (e.g. `e1`) |
| `exercise_name_he` | one of | Fallback match on Hebrew name |
| `sets` | no | default 3 |
| `reps` | no | default `10` |
| `rest_sec` | no | default 60 |
| `prescribed_weight` | no | kg |

Endpoint: `POST /coach/import/program` (multipart file + field `clientId`, optional `name`).

## M12 — Menu CSV

Example: `docs/samples/menu-import.example.csv`

| Column | Required | Notes |
|--------|----------|-------|
| `meal_name` | yes | e.g. ארוחת בוקר |
| `meal_time` | no | `HH:MM` |
| `item_name` | yes | Display name |
| `qty_g` | yes | Grams |
| `kcal`, `protein`, `carbs`, `fat` | yes | Totals for that qty |
| `alt_name`, `alt_qty_g`, `alt_kcal`, `alt_protein`, `alt_carbs`, `alt_fat` | no | One alternative per row; repeat item rows for more alts |

Endpoint: `POST /coach/import/menu` (multipart file + field `clientId`).

## M11 / C17 — Auto food alternatives

`GET /coach/foods/suggest-alternatives?kcal=&protein=&carbs=&fat=&qtyG=100`  
`GET /client/nutrition/suggest-alternatives?...`

Ranks central foods by relative distance on kcal + macros (tolerance ~0.45).

## C20 — Free-text meal parse

`POST /client/nutrition/parse-text` `{ "text": "2 ביצים, 150 גרם קוטג׳" }`

Rule-based Hebrew parser (same approach as the prototype) against the food DB. Returns `{ items, miss }`.
