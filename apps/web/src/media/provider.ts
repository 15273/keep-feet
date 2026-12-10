/**
 * Exercise media provider abstraction.
 *
 * UI always consumes `resolveExerciseMedia(...)` so a future paid library
 * (e.g. MoveKit MP4s) can replace the animation per exercise without UI changes.
 */

export type MediaProviderId = "everkinetic" | "cc0-svg" | "movekit" | "custom";

export type ExerciseMedia =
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
  type: "video" | "flip" | "image";
  src?: string;
  srcs?: [string, string];
  credit?: string;
  creditHe?: string;
  poster?: string;
};

let catalog: EverkineticCatalog | null = null;
const overrides = new Map<string, MediaOverride>();

const CC0_CREDIT = "איורים מקוריים AVIVFIT (CC0)";
const CC0_CREDIT_EN = "Original AVIVFIT illustrations (CC0)";

export async function loadEverkineticCatalog(): Promise<EverkineticCatalog> {
  if (catalog) return catalog;
  const res = await fetch("/exercises/everkinetic/catalog.json");
  if (!res.ok) throw new Error("everkinetic catalog missing");
  catalog = (await res.json()) as EverkineticCatalog;
  return catalog;
}

export function getEverkineticCatalogSync(): EverkineticCatalog | null {
  return catalog;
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
  if (o.type === "video" && o.src) {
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
 * 2. Everkinetic catalog by exercise code
 * 3. Everkinetic catalog by anim_key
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

  const cat = catalog;
  if (cat) {
    if (code && cat.byCode[code]) return fromEverkinetic(cat.byCode[code]);
    if (anim && cat.byAnim[anim]) return fromEverkinetic(cat.byAnim[anim]);
  }

  if (anim) return cc0Flip(anim);
  return cc0Flip("bench");
}

export function mediaCoverage(): { matched: number; fallback: number; matchedCodes: string[] } {
  const matchedCodes = catalog?.matchedCodes ?? [];
  return {
    matched: matchedCodes.length,
    fallback: Math.max(0, 47 - matchedCodes.length),
    matchedCodes,
  };
}
