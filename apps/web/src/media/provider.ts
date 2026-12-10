/**
 * Exercise media provider abstraction.
 *
 * UI always consumes `resolveExerciseMedia(...)` so a future paid library
 * (e.g. MoveKit MP4s) can replace the animation per exercise without UI changes.
 *
 * Preference order: override → OED → Everkinetic → CC0.
 */

export type MediaProviderId = "oed" | "everkinetic" | "cc0-svg" | "movekit" | "custom";

export type ExerciseMedia =
  | {
      provider: "oed";
      type: "webp";
      src: string;
      still?: string;
      credit: string;
      creditHe: string;
      lazy?: boolean;
    }
  | {
      provider: "everkinetic" | "cc0-svg" | "custom";
      type: "flip";
      /** start / end (or peak) frame URLs */
      srcs: [string, string];
      credit: string;
      creditHe: string;
      lazy?: boolean;
    }
  | {
      provider: "movekit" | "custom";
      type: "video";
      src: string;
      credit: string;
      creditHe: string;
      poster?: string;
      lazy?: boolean;
    }
  | {
      provider: "custom";
      type: "image";
      src: string;
      credit: string;
      creditHe: string;
      lazy?: boolean;
    };

export type OedEntry = {
  provider: "oed";
  oedId: string;
  title: string;
  equipment: string[];
  muscles: { primary?: string[]; secondary?: string[] };
  src: string;
  /** First-frame still for prefers-reduced-motion */
  still?: string;
  license: string;
  credit: string;
  creditHe: string;
};

export type OedCatalog = {
  source: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  modifications: string;
  byCode: Record<string, OedEntry>;
  byAnim: Record<string, OedEntry>;
  matchedCodes: string[];
  matchedCount: number;
  uniqueIds: string[];
};

export type EverkineticEntry = {
  provider: "everkinetic";
  everkineticId: string;
  title: string;
  name: string;
  start: string;
  end: string;
  license: string;
  credit: string;
  creditHe: string;
};

export type EverkineticCatalog = {
  source: string;
  license: string;
  licenseUrl: string;
  note: string;
  byCode: Record<string, EverkineticEntry>;
  byAnim: Record<string, EverkineticEntry>;
  matchedCodes: string[];
  matchedCount: number;
  uniqueArtIds: string[];
};

/** Optional per-exercise overrides (e.g. MoveKit MP4 later). */
export type MediaOverride = {
  provider: MediaProviderId;
  type: "video" | "flip" | "image" | "webp";
  src?: string;
  srcs?: [string, string];
  credit?: string;
  creditHe?: string;
  poster?: string;
};

let oedCatalog: OedCatalog | null = null;
let everkineticCatalog: EverkineticCatalog | null = null;
const overrides = new Map<string, MediaOverride>();

const CC0_CREDIT = "איורים מקוריים AVIVFIT (CC0)";
const CC0_CREDIT_EN = "Original AVIVFIT illustrations (CC0)";
const TOTAL_SEEDED = 300;

export async function loadOedCatalog(): Promise<OedCatalog> {
  if (oedCatalog) return oedCatalog;
  const res = await fetch("/exercises/oed/catalog.json");
  if (!res.ok) throw new Error("oed catalog missing");
  oedCatalog = (await res.json()) as OedCatalog;
  return oedCatalog;
}

export async function loadEverkineticCatalog(): Promise<EverkineticCatalog> {
  if (everkineticCatalog) return everkineticCatalog;
  const res = await fetch("/exercises/everkinetic/catalog.json");
  if (!res.ok) throw new Error("everkinetic catalog missing");
  everkineticCatalog = (await res.json()) as EverkineticCatalog;
  return everkineticCatalog;
}

/** Load OED first, then Everkinetic (both optional; failures fall through). */
export async function loadMediaCatalogs(): Promise<void> {
  await Promise.allSettled([loadOedCatalog(), loadEverkineticCatalog()]);
}

export function getOedCatalogSync(): OedCatalog | null {
  return oedCatalog;
}

export function getEverkineticCatalogSync(): EverkineticCatalog | null {
  return everkineticCatalog;
}

/** Register a paid/custom media override for a single exercise code. */
export function setExerciseMediaOverride(code: string, media: MediaOverride): void {
  overrides.set(code, media);
}

export function clearExerciseMediaOverride(code: string): void {
  overrides.delete(code);
}

function cc0Flip(animKey: string): ExerciseMedia {
  return {
    provider: "cc0-svg",
    type: "flip",
    srcs: [`/exercises/${animKey}-start.svg`, `/exercises/${animKey}-peak.svg`],
    credit: CC0_CREDIT_EN,
    creditHe: CC0_CREDIT,
    lazy: true,
  };
}

function fromOed(entry: OedEntry): ExerciseMedia {
  return {
    provider: "oed",
    type: "webp",
    src: entry.src,
    still: entry.still || entry.src.replace(/\.webp$/, "-still.webp"),
    credit: entry.credit,
    creditHe: entry.creditHe,
    lazy: true,
  };
}

function fromEverkinetic(entry: EverkineticEntry): ExerciseMedia {
  return {
    provider: "everkinetic",
    type: "flip",
    srcs: [entry.start, entry.end],
    credit: entry.credit,
    creditHe: entry.creditHe,
    lazy: true,
  };
}

function fromOverride(o: MediaOverride): ExerciseMedia | null {
  if ((o.type === "video" || o.type === "webp") && o.src) {
    if (o.type === "webp" || o.provider === "oed") {
      return {
        provider: "oed",
        type: "webp",
        src: o.src,
        credit: o.credit || "Open Exercises Dataset by Laurent Wu, CC BY 4.0",
        creditHe: o.creditHe || o.credit || "Open Exercises Dataset מאת Laurent Wu, CC BY 4.0",
        lazy: true,
      };
    }
    return {
      provider: o.provider === "movekit" ? "movekit" : "custom",
      type: "video",
      src: o.src,
      poster: o.poster,
      credit: o.credit || "Custom media",
      creditHe: o.creditHe || o.credit || "מדיה מותאמת",
      lazy: true,
    };
  }
  if (o.type === "flip" && o.srcs) {
    return {
      provider: o.provider === "everkinetic" ? "everkinetic" : "custom",
      type: "flip",
      srcs: o.srcs,
      credit: o.credit || "Custom media",
      creditHe: o.creditHe || o.credit || "מדיה מותאמת",
      lazy: true,
    };
  }
  if (o.type === "image" && o.src) {
    return {
      provider: "custom",
      type: "image",
      src: o.src,
      credit: o.credit || "Custom media",
      creditHe: o.creditHe || o.credit || "מדיה מותאמת",
      lazy: true,
    };
  }
  return null;
}

/**
 * Resolve media for an exercise. Preference order:
 * 1. Explicit override (MoveKit / custom)
 * 2. Open Exercises Dataset (OED) animated WebP
 * 3. Everkinetic catalog by exercise code / anim_key
 * 4. Bundled CC0 start/peak SVG pair
 */
export function resolveExerciseMedia(opts: {
  code?: string | null;
  animKey?: string | null;
}): ExerciseMedia {
  const code = opts.code || "";
  const anim = opts.animKey || "";

  const ov = code ? overrides.get(code) : undefined;
  if (ov) {
    const m = fromOverride(ov);
    if (m) return m;
  }

  const oed = oedCatalog;
  if (oed) {
    if (code && oed.byCode[code]) return fromOed(oed.byCode[code]);
    if (anim && oed.byAnim[anim]) return fromOed(oed.byAnim[anim]);
  }

  const cat = everkineticCatalog;
  if (cat) {
    if (code && cat.byCode[code]) return fromEverkinetic(cat.byCode[code]);
    if (anim && cat.byAnim[anim]) return fromEverkinetic(cat.byAnim[anim]);
  }

  if (anim) return cc0Flip(anim);
  return cc0Flip("bench");
}

export function mediaCoverage(): {
  oed: number;
  everkineticOnly: number;
  cc0Only: number;
  matched: number;
  fallback: number;
  matchedCodes: string[];
  oedCodes: string[];
} {
  const oedCodes = oedCatalog?.matchedCodes ?? [];
  const ekCodes = everkineticCatalog?.matchedCodes ?? [];
  const oedSet = new Set(oedCodes);
  const everkineticOnly = ekCodes.filter((c) => !oedSet.has(c)).length;
  const matched = oedCodes.length + everkineticOnly;
  return {
    oed: oedCodes.length,
    everkineticOnly,
    cc0Only: Math.max(0, TOTAL_SEEDED - matched),
    matched,
    fallback: Math.max(0, TOTAL_SEEDED - oedCodes.length),
    matchedCodes: oedCodes,
    oedCodes,
  };
}
