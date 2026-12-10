#!/usr/bin/env node
/**
 * Idempotent Tzameret (Israeli MoH nutrition DB) → foods table.
 *
 * Reads CSVs from data/tzameret/ (or downloads via data.gov.il when --fetch).
 * Dedupes against existing central foods by Hebrew name (normalized) and by
 * (source, external_id). Does not invent nutrient values.
 *
 * Usage:
 *   node scripts/import-tzameret.mjs [--fetch] [--dry-run]
 * Env: DATABASE_URL (admin) required unless --dry-run
 */
import { createReadStream } from "node:fs";
import { access, mkdir, writeFile, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import pg from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dataDir = join(root, "data/tzameret");

const FOODS_URL =
  "https://data.gov.il/dataset/d4f9c425-d657-4852-bd58-0cceb96a5f6d/resource/c3cb0630-0650-46c1-a068-82d575c094b2/download/moh_mitzrachim.csv";
const UNITS_TABLE_URL =
  "https://data.gov.il/api/3/action/datastore_search?resource_id=98fb46fe-e8de-4067-94d2-b0a8ea4269da&limit=1000";
const SERVINGS_RESOURCE = "755d28c0-75f7-40e1-9c8c-ecdd106f9b2d";

const args = new Set(process.argv.slice(2));
const doFetch = args.has("--fetch");
const dryRun = args.has("--dry-run");

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function normalizeName(s) {
  return String(s || "")
    .replace(/\u05F3/g, "'")
    .replace(/[״"]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function parseCsv(path) {
  const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  let headers = null;
  const rows = [];
  for await (const line of rl) {
    const raw = line.replace(/^\uFEFF/, "");
    if (!raw.trim()) continue;
    const cols = splitCsv(raw);
    if (!headers) {
      headers = cols.map((h) => h.trim());
      continue;
    }
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = cols[i] ?? "";
    });
    rows.push(obj);
  }
  return rows;
}

function splitCsv(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQ = !inQ;
      continue;
    }
    if (ch === "," && !inQ) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

async function fetchFoodsCsv() {
  await mkdir(dataDir, { recursive: true });
  const dest = join(dataDir, "moh_mitzrachim.csv");
  const res = await fetch(FOODS_URL, {
    headers: { "User-Agent": "AVIVFIT-tzameret-import/1.0" },
  });
  if (!res.ok) throw new Error(`foods CSV fetch failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // Detect HTML/login walls
  if (buf.slice(0, 32).toString("utf8").includes("<!")) {
    throw new Error("foods CSV fetch returned HTML (blocked)");
  }
  await writeFile(dest, buf);
  console.log("fetched foods CSV", buf.length);
  return dest;
}

async function fetchUnitsViaDatastore() {
  await mkdir(dataDir, { recursive: true });
  // unit name table
  const uRes = await fetch(UNITS_TABLE_URL);
  const uJson = await uRes.json();
  if (!uJson.success) throw new Error("units table fetch failed");
  const unitRows = uJson.result.records;
  const unitPath = join(dataDir, "moh_yehidot_mida.csv");
  await writeFile(
    unitPath,
    "\uFEFF" +
      "smlmida,shmmida\n" +
      unitRows.map((r) => `${r.smlmida},${csvEscape(r.shmmida)}`).join("\n") +
      "\n",
  );

  // per-food servings — paginate
  const servings = [];
  let offset = 0;
  for (;;) {
    const url = `https://data.gov.il/api/3/action/datastore_search?resource_id=${SERVINGS_RESOURCE}&limit=1000&offset=${offset}`;
    const res = await fetch(url);
    const j = await res.json();
    if (!j.success) throw new Error("servings fetch failed");
    const batch = j.result.records || [];
    if (!batch.length) break;
    servings.push(...batch);
    offset += batch.length;
    process.stdout.write(`\rservings ${servings.length}/${j.result.total}`);
    if (servings.length >= j.result.total) break;
  }
  console.log("\nservings rows", servings.length);
  const sPath = join(dataDir, "moh_yehidot_mida_lemitzrachim.csv");
  await writeFile(
    sPath,
    "\uFEFF" +
      "mmitzrach,mida,mishkal\n" +
      servings.map((r) => `${r.mmitzrach},${r.mida},${r.mishkal}`).join("\n") +
      "\n",
  );
  return { unitPath, sPath };
}

function csvEscape(s) {
  const t = String(s ?? "");
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

async function main() {
  let foodsPath = join(dataDir, "moh_mitzrachim.csv");
  let unitsPath = join(dataDir, "moh_yehidot_mida.csv");
  let servingsPath = join(dataDir, "moh_yehidot_mida_lemitzrachim.csv");

  if (doFetch) {
    foodsPath = await fetchFoodsCsv();
    const u = await fetchUnitsViaDatastore();
    unitsPath = u.unitPath;
    servingsPath = u.sPath;
  }

  for (const p of [foodsPath, unitsPath, servingsPath]) {
    try {
      await access(p);
    } catch {
      throw new Error(`missing ${p}; run with --fetch or place CSVs under data/tzameret/`);
    }
  }

  console.log("parsing CSVs…");
  const foods = await parseCsv(foodsPath);
  const units = await parseCsv(unitsPath);
  const servings = await parseCsv(servingsPath);
  const unitName = new Map(units.map((u) => [String(u.smlmida), String(u.shmmida || "").trim()]));

  const servingsByFood = new Map();
  for (const s of servings) {
    const fid = String(s.mmitzrach);
    const grams = num(s.mishkal);
    const name = unitName.get(String(s.mida)) || `יחידה ${s.mida}`;
    if (!grams || grams <= 0) continue;
    const list = servingsByFood.get(fid) || [];
    // keep a few common units
    if (list.length < 6) list.push({ name, grams });
    servingsByFood.set(fid, list);
  }

  // Prefer edible ingredients / foods with energy; skip empty names
  const prepared = [];
  for (const f of foods) {
    const name = String(f.shmmitzrach || "").trim();
    const externalId = String(f.smlmitzrach || "").trim();
    if (!name || !externalId) continue;
    const kcal = num(f.food_energy);
    if (kcal === null) continue;
    prepared.push({
      external_id: externalId,
      name,
      english_name: String(f.english_name || "").trim() || null,
      kcal_per_100g: kcal,
      protein_per_100g: num(f.protein) ?? 0,
      carbs_per_100g: num(f.carbohydrates) ?? 0,
      fat_per_100g: num(f.total_fat) ?? 0,
      fiber_per_100g: num(f.total_dietary_fiber),
      sugar_per_100g: num(f.total_sugars),
      sodium_mg_per_100g: num(f.sodium),
      servings: servingsByFood.get(externalId) || [],
    });
  }
  console.log(`prepared ${prepared.length} foods from ${foods.length} rows`);

  if (dryRun) {
    console.log("sample", prepared.slice(0, 3));
    console.log("dry-run complete");
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL required");
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  try {
    await client.query("BEGIN");
    // Existing central foods by normalized name (for dedupe with seed)
    const { rows: existing } = await client.query(
      `SELECT id, name, external_id, source FROM foods
       WHERE deleted_at IS NULL AND owner_type='central'`,
    );
    const byExt = new Map();
    const byName = new Map();
    for (const r of existing) {
      if (r.external_id) byExt.set(`${r.source}|${r.external_id}`, r.id);
      byName.set(normalizeName(r.name), r.id);
    }

    for (const f of prepared) {
      const extKey = `tzameret|${f.external_id}`;
      const servingsJson = JSON.stringify(f.servings);
      const primaryUnit = f.servings[0];
      const unitNameVal = primaryUnit?.name || "גרם";
      const unitGrams = primaryUnit?.grams || 1;

      if (byExt.has(extKey)) {
        await client.query(
          `UPDATE foods SET
             name=$2, english_name=$3,
             kcal_per_100g=$4, protein_per_100g=$5, carbs_per_100g=$6, fat_per_100g=$7,
             fiber_per_100g=$8, sugar_per_100g=$9, sodium_mg_per_100g=$10,
             servings=$11::jsonb, unit_name=$12, unit_grams=$13, source='tzameret', updated_at=now()
           WHERE id=$1`,
          [
            byExt.get(extKey),
            f.name,
            f.english_name,
            f.kcal_per_100g,
            f.protein_per_100g,
            f.carbs_per_100g,
            f.fat_per_100g,
            f.fiber_per_100g,
            f.sugar_per_100g,
            f.sodium_mg_per_100g,
            servingsJson,
            unitNameVal,
            unitGrams,
          ],
        );
        updated++;
        continue;
      }

      const nameKey = normalizeName(f.name);
      if (byName.has(nameKey)) {
        // Attach Tzameret id/macros to existing seed row (enrich, don't duplicate)
        await client.query(
          `UPDATE foods SET
             external_id=$2, english_name=COALESCE($3, english_name),
             kcal_per_100g=$4, protein_per_100g=$5, carbs_per_100g=$6, fat_per_100g=$7,
             fiber_per_100g=$8, sugar_per_100g=$9, sodium_mg_per_100g=$10,
             servings=$11::jsonb,
             unit_name=CASE WHEN unit_name IS NULL OR unit_name='גרם' THEN $12 ELSE unit_name END,
             unit_grams=CASE WHEN unit_grams IS NULL OR unit_grams=1 THEN $13 ELSE unit_grams END,
             source=CASE WHEN source IS NULL OR source IN ('prototype','seed') THEN 'tzameret' ELSE source END,
             updated_at=now()
           WHERE id=$1`,
          [
            byName.get(nameKey),
            f.external_id,
            f.english_name,
            f.kcal_per_100g,
            f.protein_per_100g,
            f.carbs_per_100g,
            f.fat_per_100g,
            f.fiber_per_100g,
            f.sugar_per_100g,
            f.sodium_mg_per_100g,
            servingsJson,
            unitNameVal,
            unitGrams,
          ],
        );
        byExt.set(extKey, byName.get(nameKey));
        updated++;
        continue;
      }

      const { rows } = await client.query(
        `INSERT INTO foods (
           name, english_name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
           fiber_per_100g, sugar_per_100g, sodium_mg_per_100g,
           unit_name, unit_grams, servings, source, external_id, owner_type
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,'tzameret',$13,'central')
         RETURNING id`,
        [
          f.name,
          f.english_name,
          f.kcal_per_100g,
          f.protein_per_100g,
          f.carbs_per_100g,
          f.fat_per_100g,
          f.fiber_per_100g,
          f.sugar_per_100g,
          f.sodium_mg_per_100g,
          unitNameVal,
          unitGrams,
          servingsJson,
          f.external_id,
        ],
      );
      byExt.set(extKey, rows[0].id);
      byName.set(nameKey, rows[0].id);
      inserted++;
    }

    // Merge leftover seed/prototype central foods that share a normalized Hebrew name
    // with a Tzameret row (keep Tzameret, soft-delete the duplicate seed row).
    const merged = await client.query(
      `UPDATE foods AS seed
       SET deleted_at = now(), updated_at = now()
       FROM foods AS tz
       WHERE seed.deleted_at IS NULL
         AND tz.deleted_at IS NULL
         AND seed.owner_type = 'central'
         AND tz.owner_type = 'central'
         AND tz.source = 'tzameret'
         AND seed.id <> tz.id
         AND lower(regexp_replace(seed.name, '\\s+', ' ', 'g'))
           = lower(regexp_replace(tz.name, '\\s+', ' ', 'g'))
         AND (seed.source IS NULL OR seed.source IN ('prototype','seed',''))
       RETURNING seed.id`,
    );
    skipped += merged.rowCount ?? 0;

    await client.query("COMMIT");
    console.log(
      JSON.stringify(
        { inserted, updated, skippedDuplicates: merged.rowCount ?? 0, total: prepared.length },
        null,
        2,
      ),
    );
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
