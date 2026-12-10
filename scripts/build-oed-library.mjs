#!/usr/bin/env node
/**
 * Build ~300-exercise OED library:
 * - select common gym movements from OED en.json
 * - download + optimize animated WebP (+ still) into apps/api/static/exercises/oed/
 * - write apps/web/public/exercises/oed/catalog.json (URLs point at /media/…)
 * - merge Hebrew metadata into apps/api/src/db/seed-data.json
 * - update exercise-muscles.json
 *
 * Usage: node scripts/build-oed-library.mjs [--skip-download] [--limit N]
 */
import { createWriteStream } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  access,
  unlink,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import sharp from "sharp";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const apiMediaDir = join(root, "apps/api/static/exercises/oed");
const webOedDir = join(root, "apps/web/public/exercises/oed");
const seedPath = join(root, "apps/api/src/db/seed-data.json");
const musclesPath = join(root, "apps/web/src/media/exercise-muscles.json");
const selectedCache = join(root, "scripts/data/oed-selected.json");

const OED_EN = "https://laurentwu.github.io/open-exercises-dataset/data/en.json";
const OED_MEDIA = "https://laurentwu.github.io/open-exercises-dataset/media";
const CREDIT = "Open Exercises Dataset by Laurent Wu, CC BY 4.0";
const CREDIT_HE = "Open Exercises Dataset מאת Laurent Wu, CC BY 4.0";
const MEDIA_BASE = "/media/exercises/oed";

const args = new Set(process.argv.slice(2));
const skipDownload = args.has("--skip-download");
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : 300;

const MUSCLE_OED_TO_BH = {
  chest: "chest",
  "front-delts": "front-deltoids",
  "side-delts": "front-deltoids",
  "rear-delts": "back-deltoids",
  shoulders: "front-deltoids",
  delts: "front-deltoids",
  triceps: "triceps",
  biceps: "biceps",
  forearms: "forearm",
  forearm: "forearm",
  lats: "upper-back",
  "upper-back": "upper-back",
  traps: "trapezius",
  trapezius: "trapezius",
  "lower-back": "lower-back",
  erectors: "lower-back",
  abs: "abs",
  core: "abs",
  obliques: "obliques",
  quads: "quadriceps",
  quadriceps: "quadriceps",
  hamstrings: "hamstring",
  hamstring: "hamstring",
  glutes: "gluteal",
  gluteal: "gluteal",
  calves: "calves",
  adductors: "adductor",
  adductor: "adductor",
  abductors: "abductors",
  neck: "neck",
  hip_flexors: "quadriceps",
  "hip-flexors": "quadriceps",
};

const MUSCLE_GROUP_HE = {
  chest: "חזה",
  triceps: "יד אחורית",
  biceps: "יד קדמית",
  forearm: "יד קדמית",
  "front-deltoids": "כתפיים",
  "back-deltoids": "כתפיים",
  trapezius: "כתפיים",
  "upper-back": "גב",
  "lower-back": "גב",
  abs: "בטן",
  obliques: "בטן",
  quadriceps: "רגליים",
  hamstring: "רגליים",
  gluteal: "ישבן",
  calves: "שוקיים",
  adductor: "רגליים",
  abductors: "רגליים",
  neck: "כתפיים",
};

const EQUIP_HE = {
  barbell: "מוט",
  dumbbell: "משקולות",
  cable: "כבל",
  machine: "מכונה",
  bodyweight: "משקל גוף",
  kettlebell: "קטלבל",
  band: "גומיות",
};

const PHRASE_HE = [
  [/barbell/gi, "עם מוט"],
  [/dumbbells?/gi, "עם משקולות"],
  [/kettlebell/gi, "עם קטלבל"],
  [/cable/gi, "בכבל"],
  [/machine/gi, "במכונה"],
  [/smith(?:\s+machine)?/gi, "בסמית'"],
  [/resistance[- ]?band/gi, "עם גומייה"],
  [/ez[- ]?bar/gi, "עם מוט EZ"],
  [/trap[- ]?bar/gi, "עם מוט משושה"],
  [/incline/gi, "בשיפוע חיובי"],
  [/decline/gi, "בשיפוע שלילי"],
  [/seated/gi, "בישיבה"],
  [/standing/gi, "בעמידה"],
  [/lying/gi, "בשכיבה"],
  [/kneeling/gi, "על הברכיים"],
  [/single[- ]arm/gi, "ביד אחת"],
  [/single[- ]leg/gi, "ברגל אחת"],
  [/one[- ]arm/gi, "ביד אחת"],
  [/one[- ]leg/gi, "ברגל אחת"],
  [/close[- ]grip/gi, "באחיזה צרה"],
  [/wide[- ]grip/gi, "באחיזה רחבה"],
  [/neutral[- ]grip/gi, "באחיזה ניטרלית"],
  [/overhead/gi, "מעל הראש"],
  [/bent[- ]over/gi, "בכיפוף"],
  [/romanian/gi, "רומני"],
  [/sumo/gi, "סומו"],
  [/bulgarian/gi, "בולגרי"],
  [/goblet/gi, "גובלט"],
  [/hammer/gi, "פטיש"],
  [/preacher/gi, "על ספסל סקוט"],
  [/front/gi, "קדמי"],
  [/back/gi, "אחורי"],
  [/lateral/gi, "צידי"],
  [/rear/gi, "אחורי"],
  [/hanging/gi, "בתלייה"],
  [/assisted/gi, "מסתייע"],
  [/weighted/gi, "עם משקל"],
];

const MOVE_HE = [
  [/\bbench press\b/i, "לחיצת חזה"],
  [/\bchest press\b/i, "לחיצת חזה"],
  [/\bshoulder press\b/i, "לחיצת כתפיים"],
  [/\boverhead press\b/i, "לחיצת כתפיים"],
  [/\bmilitary press\b/i, "לחיצה צבאית"],
  [/\bpush press\b/i, "דחיפת כתפיים"],
  [/\bdeadlift\b/i, "דדליפט"],
  [/\bsquat\b/i, "סקוואט"],
  [/\blunge\b/i, "לאנג'"],
  [/\bsplit squat\b/i, "סקוואט מפוצל"],
  [/\bhip thrust\b/i, "הרמת אגן"],
  [/\bglute bridge\b/i, "גשר ישבן"],
  [/\brow\b/i, "חתירה"],
  [/\bpulldown\b/i, "משיכת פולי"],
  [/\blat pulldown\b/i, "משיכת פולי עליון"],
  [/\bpull[- ]?up\b/i, "מתח"],
  [/\bchin[- ]?up\b/i, "מתח באחיזה הפוכה"],
  [/\bpush[- ]?up\b/i, "שכיבות סמיכה"],
  [/\bdip\b/i, "מקבילים"],
  [/\bflye?s?\b/i, "פרפר"],
  [/\bcrossover\b/i, "קרוסאובר"],
  [/\bcurl\b/i, "כפיפת מרפקים"],
  [/\bextension\b/i, "פשיטה"],
  [/\btriceps pushdown\b/i, "פשיטת מרפקים בפולי"],
  [/\bpushdown\b/i, "פשיטת מרפקים בפולי"],
  [/\bskull crusher\b/i, "פשיטת מרפקים בשכיבה"],
  [/\bkickback\b/i, "בעיטת אחורית"],
  [/\braise\b/i, "הרמה"],
  [/\bshrug\b/i, "שראגס"],
  [/\bface pull\b/i, "משיכה לפנים"],
  [/\bleg press\b/i, "מכבש רגליים"],
  [/\bleg extension\b/i, "פשיטת ברכיים"],
  [/\bleg curl\b/i, "כפיפת ברכיים"],
  [/\bcalf raise\b/i, "הרמת עקבים"],
  [/\bcrunch\b/i, "כפיפות בטן"],
  [/\bsit[- ]?up\b/i, "כפיפות בטן מלאות"],
  [/\bplank\b/i, "פלאנק"],
  [/\bleg raise\b/i, "הרמת רגליים"],
  [/\btuck\b/i, "כיווץ"],
  [/\bswing\b/i, "סווינג"],
  [/\bsnatch\b/i, "סנאץ'"],
  [/\bclean\b/i, "קלין"],
  [/\bgood morning\b/i, "בוקר טוב"],
  [/\bpullover\b/i, "פולאובר"],
  [/\breverse flye?\b/i, "פרפר הפוך"],
  [/\bupright row\b/i, "חתירה אנכית"],
  [/\bhip abduction\b/i, "הרחקת ירך"],
  [/\bhip adduction\b/i, "קירוב ירך"],
  [/\bstep[- ]?up\b/i, "עלייה על משטח"],
  [/\bbird dog\b/i, "ברד דוג"],
  [/\bdead bug\b/i, "חיפושית מתה"],
  [/\brussian twist\b/i, "טוויסט רוסי"],
  [/\bwoodchop\b/i, "חטיבת עצים"],
  [/\bfarmer(?:'s)? walk\b/i, "הליכת חוואי"],
  [/\bturkish get[- ]?up\b/i, "קימה טורקית"],
  [/\bthruster\b/i, "טראסטר"],
  [/\bbox squat\b/i, "סקוואט לקופסה"],
  [/\bhack squat\b/i, "האק סקוואט"],
  [/\bpendlay\b/i, "פנדליי"],
  [/\bt[- ]bar\b/i, "טי-בר"],
  [/\bchest supported\b/i, "עם תמיכת חזה"],
];

function eqClass(equipment) {
  const eq = new Set(equipment || []);
  if (eq.has("barbell") || eq.has("ez-bar") || eq.has("trap-bar")) return "barbell";
  if (eq.has("dumbbell")) return "dumbbell";
  if (eq.has("cable-machine")) return "cable";
  if (eq.has("machine") || eq.has("smith-machine")) return "machine";
  if (eq.has("kettlebell")) return "kettlebell";
  if (eq.has("resistance-band")) return "band";
  return "bodyweight";
}

function mapMuscles(list = []) {
  const out = [];
  for (const m of list) {
    const id = MUSCLE_OED_TO_BH[m] || MUSCLE_OED_TO_BH[String(m).toLowerCase()];
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function muscleGroupHe(primary = []) {
  const mapped = mapMuscles(primary);
  if (!mapped.length) return "רגליים";
  return MUSCLE_GROUP_HE[mapped[0]] || "רגליים";
}

function translateName(english) {
  let s = english;
  // Prefer whole-move replacements first (longer patterns already ordered roughly)
  for (const [re, he] of MOVE_HE) {
    if (re.test(s)) {
      s = s.replace(re, he);
      break;
    }
  }
  for (const [re, he] of PHRASE_HE) s = s.replace(re, he);
  s = s
    .replace(/\bwith\b/gi, "")
    .replace(/\bon\b/gi, "")
    .replace(/\bthe\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  // If mostly Latin remains, keep English name as fallback suffix
  const hebrewRatio = (s.match(/[\u0590-\u05FF]/g) || []).length / Math.max(s.length, 1);
  if (hebrewRatio < 0.35) return english; // fallback: English (UI still has name_en)
  return s;
}

function cueHe(steps = [], tips = []) {
  const src = [...tips.slice(0, 2), ...steps.slice(0, 3)].filter(Boolean);
  const cues = src.slice(0, 4).map((t) => {
    // Keep short; lightly Hebrew-prefix common coaching if still English
    const heish = translateName(t);
    if ((heish.match(/[\u0590-\u05FF]/g) || []).length > 3) return heish.slice(0, 120);
    // Fixed short Hebrew coaching wrappers for English tips
    return `שמרו על טכניקה: ${t}`.slice(0, 140);
  });
  if (!cues.length) return ["בצעו בטווח תנועה מלא עם שליטה.", "נשפו במאמץ העיקרי."];
  return cues;
}

function isGym(e) {
  if (e.deprecated || e.category !== "strength") return false;
  if (!e.media?.webp) return false;
  const eq = new Set(e.equipment || []);
  const bad = new Set([
    "treadmill",
    "elliptical",
    "stationary-bike",
    "stair-climber",
    "rowing-machine",
    "ski-erg",
    "arm-ergometer",
  ]);
  for (const b of bad) if (eq.has(b)) return false;
  return true;
}

function score(e, existingIds) {
  let s = 0;
  const name = e.name.toLowerCase();
  for (const kw of [
    "press",
    "squat",
    "deadlift",
    "row",
    "curl",
    "extension",
    "raise",
    "pull",
    "push",
    "lunge",
    "fly",
    "thrust",
    "shrug",
    "dip",
    "chin",
    "plank",
    "crunch",
    "kickback",
    "pulldown",
    "swing",
    "snatch",
    "clean",
    "hip",
    "calf",
    "bench",
  ]) {
    if (name.includes(kw)) s += 3;
  }
  if (e.mechanic === "compound") s += 5;
  else if (e.mechanic === "isolation") s += 2;
  if (existingIds.has(e.id)) s += 500;
  return s;
}

function selectExercises(all, existingByOed, limit) {
  const existingIds = new Set(Object.keys(existingByOed));
  const cands = all.filter(isGym);
  const CAPS = {
    barbell: 50,
    dumbbell: 65,
    cable: 40,
    machine: 40,
    bodyweight: 45,
    kettlebell: 30,
    band: 30,
  };
  const buckets = Object.fromEntries(Object.keys(CAPS).map((k) => [k, []]));
  for (const e of [...cands].sort((a, b) => score(b, existingIds) - score(a, existingIds) || a.name.localeCompare(b.name))) {
    const ec = eqClass(e.equipment);
    if (buckets[ec]) buckets[ec].push(e);
  }
  const selected = [];
  const seen = new Set();
  // keep existing first
  for (const id of existingIds) {
    const e = all.find((x) => x.id === id);
    if (e) {
      selected.push(e);
      seen.add(id);
    }
  }
  for (const [ec, cap] of Object.entries(CAPS)) {
    for (const e of buckets[ec]) {
      if (seen.has(e.id)) continue;
      const cur = selected.filter((x) => eqClass(x.equipment) === ec).length;
      if (cur >= cap) break;
      selected.push(e);
      seen.add(e.id);
    }
  }
  for (const e of cands.sort((a, b) => score(b, existingIds) - score(a, existingIds))) {
    if (selected.length >= limit) break;
    if (seen.has(e.id)) continue;
    selected.push(e);
    seen.add(e.id);
  }
  return selected.slice(0, limit);
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${url} -> ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

async function optimizeWebp(src, destAnim, destStill) {
  const img = sharp(src, { animated: true, limitInputPixels: false });
  const meta = await img.metadata();
  const width = Math.min(meta.width || 512, 480);
  await sharp(src, { animated: true, limitInputPixels: false })
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 58, effort: 4, loop: meta.loop ?? 0 })
    .toFile(destAnim);
  // first frame still
  await sharp(src, { pages: 1, limitInputPixels: false })
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 70, effort: 4 })
    .toFile(destStill);
}

async function ensureMedia(oedId) {
  const animOut = join(apiMediaDir, `${oedId}.webp`);
  const stillOut = join(apiMediaDir, `${oedId}-still.webp`);
  try {
    await access(animOut);
    await access(stillOut);
    return;
  } catch {
    /* download */
  }
  // Prefer already-bundled web copy if present
  const webAnim = join(webOedDir, `${oedId}.webp`);
  const tmp = join(apiMediaDir, `${oedId}.src.webp`);
  try {
    await access(webAnim);
    await copyFile(webAnim, tmp);
  } catch {
    await download(`${OED_MEDIA}/${oedId}.webp`, tmp);
  }
  await optimizeWebp(tmp, animOut, stillOut);
  try {
    await unlink(tmp);
  } catch {
    /* ignore */
  }
}

async function main() {
  await mkdir(apiMediaDir, { recursive: true });
  await mkdir(join(root, "scripts/data"), { recursive: true });

  console.log("fetching OED en.json…");
  const enRes = await fetch(OED_EN);
  const enJson = await enRes.json();
  const all = enJson.exercises;

  const seed = JSON.parse(await readFile(seedPath, "utf8"));
  const oldCat = JSON.parse(await readFile(join(webOedDir, "catalog.json"), "utf8"));
  const existingByOed = {};
  for (const [code, entry] of Object.entries(oldCat.byCode || {})) {
    existingByOed[entry.oedId] = { code, anim: seed.exercises.find((e) => e.code === code)?.anim || entry.oedId };
  }
  // also map from seed name_en where possible
  for (const ex of seed.exercises) {
    const hit = Object.values(oldCat.byCode || {}).find((e) => e.title === ex.name_en || e.oedId.replace(/-/g, " ") === ex.name_en.toLowerCase());
    if (hit) existingByOed[hit.oedId] = { code: ex.code, anim: ex.anim };
  }

  const selected = selectExercises(all, existingByOed, LIMIT);
  await writeFile(selectedCache, JSON.stringify(selected.map((e) => e.id), null, 2));
  console.log(`selected ${selected.length} exercises`);

  // Assign codes: preserve e1..e47 mapping; new get e48+
  const codeByOed = { ...Object.fromEntries(Object.entries(existingByOed).map(([id, v]) => [id, v.code])) };
  let next = 48;
  const usedCodes = new Set(Object.values(codeByOed));
  while (usedCodes.has(`e${next}`)) next++;
  for (const e of selected) {
    if (!codeByOed[e.id]) {
      while (usedCodes.has(`e${next}`)) next++;
      codeByOed[e.id] = `e${next}`;
      usedCodes.add(`e${next}`);
      next++;
    }
  }

  if (!skipDownload) {
    let i = 0;
    const conc = 6;
    const queue = [...selected];
    async function worker() {
      while (queue.length) {
        const e = queue.shift();
        i++;
        process.stdout.write(`\rmedia ${i}/${selected.length} ${e.id}          `);
        try {
          await ensureMedia(e.id);
        } catch (err) {
          console.error(`\nfailed ${e.id}:`, err.message);
        }
      }
    }
    await Promise.all(Array.from({ length: conc }, () => worker()));
    console.log("\nmedia done");
  }

  const byCode = {};
  const byAnim = {};
  const matchedCodes = [];
  const uniqueIds = [];
  const newSeedExercises = [];
  const musclesJson = {};

  const oldByCode = Object.fromEntries(seed.exercises.map((e) => [e.code, e]));

  for (const e of selected) {
    const code = codeByOed[e.id];
    const prev = oldByCode[code];
    const primary = mapMuscles(e.muscles?.primary || []);
    const secondary = mapMuscles(e.muscles?.secondary || []);
    const ec = eqClass(e.equipment);
    const anim = prev?.anim || e.id;
    const name_he = prev?.name_he || translateName(e.name);
    const how = prev?.how?.length ? prev.how : cueHe(e.steps || [], e.tips || []);
    const entry = {
      provider: "oed",
      oedId: e.id,
      title: e.name,
      equipment: e.equipment || [],
      muscles: { primary: e.muscles?.primary || [], secondary: e.muscles?.secondary || [] },
      src: `${MEDIA_BASE}/${e.id}.webp`,
      still: `${MEDIA_BASE}/${e.id}-still.webp`,
      license: "CC-BY-4.0",
      credit: CREDIT,
      creditHe: CREDIT_HE,
    };
    byCode[code] = entry;
    byAnim[anim] = entry;
    matchedCodes.push(code);
    uniqueIds.push(e.id);

    newSeedExercises.push({
      code,
      name_he,
      name_en: e.name,
      muscle: prev?.muscle || muscleGroupHe(e.muscles?.primary || []),
      equipment: prev?.equipment || EQUIP_HE[ec] || "משקל גוף",
      anim,
      weight: prev?.weight ?? (ec === "bodyweight" ? 0 : 20),
      sets: prev?.sets ?? 3,
      reps: prev?.reps ?? "8-12",
      rest: prev?.rest ?? 90,
      hist: prev?.hist ?? [],
      how,
      bodyweight: ec === "bodyweight",
      primary_muscles: primary,
      secondary_muscles: secondary,
      category: e.category || "strength",
      oed_id: e.id,
      source: "oed",
      credit: CREDIT,
    });

    musclesJson[code] = { primary, secondary, anim };
  }

  // stable sort: existing numeric order then new
  newSeedExercises.sort((a, b) => {
    const na = Number(String(a.code).replace(/\D/g, "")) || 0;
    const nb = Number(String(b.code).replace(/\D/g, "")) || 0;
    return na - nb;
  });

  const catalog = {
    source: "https://github.com/laurentwu/open-exercises-dataset",
    license: "CC-BY-4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    attribution: CREDIT,
    modifications:
      "Self-hosted optimized WebP (resized/recompressed) served from API static /media; still frames extracted for prefers-reduced-motion.",
    mediaBase: MEDIA_BASE,
    byCode,
    byAnim,
    matchedCodes,
    matchedCount: matchedCodes.length,
    uniqueIds: [...new Set(uniqueIds)],
  };

  await writeFile(join(webOedDir, "catalog.json"), JSON.stringify(catalog, null, 2));
  await writeFile(join(apiMediaDir, "catalog.json"), JSON.stringify(catalog, null, 2));
  await writeFile(
    join(apiMediaDir, "NOTICE.md"),
    await readFile(join(webOedDir, "NOTICE.md"), "utf8").catch(
      () => `# OED\n\n${CREDIT}\n`,
    ),
  );
  await writeFile(musclesPath, JSON.stringify(musclesJson, null, 2));

  seed.exercises = newSeedExercises;
  await writeFile(seedPath, JSON.stringify(seed, null, 2) + "\n");

  // Slim client library for offline / demo hydrate (no media bytes)
  const libraryPath = join(webOedDir, "..", "library.json");
  const library = {
    source: "oed",
    count: newSeedExercises.length,
    exercises: newSeedExercises.map((e) => ({
      id: e.code,
      n: e.name_he,
      en: e.name_en,
      m: e.muscle,
      eq: e.equipment,
      an: e.anim || e.oed_id,
      w: e.weight || 0,
      sets: e.sets || 3,
      reps: e.reps || "8-12",
      rest: e.rest || 90,
      how: e.how || [],
      bw: !!e.bodyweight,
      primary: e.primary_muscles || [],
      secondary: e.secondary_muscles || [],
      oed_id: e.oed_id,
      credit: e.credit,
    })),
  };
  await writeFile(libraryPath, JSON.stringify(library));

  console.log(`wrote catalog (${catalog.matchedCount}), seed exercises (${seed.exercises.length}), library.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
