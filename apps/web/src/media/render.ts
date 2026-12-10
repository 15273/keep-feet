import { resolveExerciseMedia, type ExerciseMedia } from "./provider";
import { muscleMapHtml } from "./muscle-map";

function esc(s: string): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}

/** Build HTML for an exercise animation (lazy-loaded webp/flip/video/image). */
export function exerciseAnimHtml(
  opts: { code?: string; animKey?: string; alt?: string; cls?: string; compact?: boolean },
): string {
  const media = resolveExerciseMedia({ code: opts.code, animKey: opts.animKey });
  const alt = opts.alt || "תרגיל";
  const cls = opts.cls || "";
  const lazy = media.lazy !== false ? 'loading="lazy" decoding="async"' : 'decoding="async"';

  if (media.type === "webp") {
    // Animated WebP + first-frame still; CSS swaps on prefers-reduced-motion.
    const still = media.still || media.src;
    return `<div class="anim mediael ex-media webpbox ${cls}" role="img" aria-label="${esc(alt)}" data-provider="oed">
      <img class="webp-anim" src="${esc(media.src)}" alt="" ${lazy}>
      <img class="webp-still" src="${esc(still)}" alt="" ${lazy}>
    </div>`;
  }
  if (media.type === "video") {
    const poster = media.poster ? ` poster="${esc(media.poster)}"` : "";
    return `<video class="anim mediael ex-media ${cls}" src="${esc(media.src)}"${poster} autoplay loop muted playsinline ${lazy} aria-label="${esc(alt)}"></video>`;
  }
  if (media.type === "image") {
    return `<img class="anim mediael ex-media ${cls}" src="${esc(media.src)}" alt="${esc(alt)}" ${lazy}>`;
  }
  // flip: smooth crossfade start <-> end
  const boxCls = opts.compact ? "flipbox compact" : "flipbox";
  return `<div class="anim mediael ex-media ${boxCls} ${cls}" role="img" aria-label="${esc(alt)}" data-provider="${esc(media.provider)}">
    <img class="a" src="${esc(media.srcs[0])}" alt="" ${lazy}>
    <img class="b" src="${esc(media.srcs[1])}" alt="" ${lazy}>
  </div>`;
}

export function exerciseCreditHtml(opts: { code?: string; animKey?: string }): string {
  const media = resolveExerciseMedia({ code: opts.code, animKey: opts.animKey });
  return `<div class="small muted media-credit">${esc(media.creditHe || media.credit)}</div>`;
}

export function exerciseDetailVisualHtml(opts: {
  code?: string;
  animKey?: string;
  name?: string;
  primary?: string[];
  secondary?: string[];
  how?: string[];
}): string {
  const anim = exerciseAnimHtml({ code: opts.code, animKey: opts.animKey, alt: opts.name || "תרגיל" });
  const credit = exerciseCreditHtml({ code: opts.code, animKey: opts.animKey });
  const map = muscleMapHtml({
    code: opts.code,
    primary: opts.primary,
    secondary: opts.secondary,
  });
  const cues =
    opts.how && opts.how.length
      ? `<section class="card ex-cues"><h2>דגשים לביצוע</h2><ol class="how">${opts.how
          .map((s) => `<li>${esc(s)}</li>`)
          .join("")}</ol></section>`
      : "";
  // Animation on top, muscle map below, then cues
  return `<div class="ex-hero">${anim}${credit}</div>${map}${cues}`;
}

export function exerciseCardThumbHtml(opts: {
  code?: string;
  animKey?: string;
  alt?: string;
}): string {
  return exerciseAnimHtml({ ...opts, compact: true, cls: "thumb-media" });
}

export type { ExerciseMedia };
