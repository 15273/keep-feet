/** Israel gym timezone helpers (Asia/Jerusalem, including DST). */

export const GYM_TZ = "Asia/Jerusalem";

const jerusalemDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: GYM_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const jerusalemPartsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: GYM_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Calendar date in Asia/Jerusalem as YYYY-MM-DD. */
export function todayInJerusalem(now: Date = new Date()): string {
  return jerusalemDateFmt.format(now);
}

/** Format a Date or date-like value as YYYY-MM-DD in Asia/Jerusalem. */
export function formatDateInJerusalem(value: Date | string): string {
  if (typeof value === "string") {
    // Already a date-only string
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    // Postgres DATE often arrives as ISO midnight UTC — take calendar date in Jerusalem
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return jerusalemDateFmt.format(d);
    return value.slice(0, 10);
  }
  return jerusalemDateFmt.format(value);
}

/**
 * Instant for a class on a calendar date at HH:MM[:SS] wall clock in Asia/Jerusalem.
 * Correct across Israel DST transitions.
 */
export function jerusalemDateTime(classDate: string, startsAt: string): Date {
  const date = formatDateInJerusalem(classDate);
  const raw = String(startsAt).slice(0, 8);
  const time = raw.length === 5 ? `${raw}:00` : raw.length >= 8 ? raw.slice(0, 8) : `${raw}:00`;
  const [hh, mm, ss] = time.split(":").map((x) => Number(x));
  // Binary-search UTC instant whose Jerusalem wall-clock matches (handles DST).
  let lo = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    0,
    0,
    0,
  );
  let hi = lo + 36 * 3600_000; // cover UTC+2/+3 window
  const targetMin = hh * 60 + mm;
  for (let i = 0; i < 40; i++) {
    const mid = Math.floor((lo + hi) / 2);
    const parts = Object.fromEntries(
      jerusalemPartsFmt.formatToParts(new Date(mid)).map((p) => [p.type, p.value]),
    );
    const wallDate = `${parts.year}-${parts.month}-${parts.day}`;
    const wallMin = Number(parts.hour) * 60 + Number(parts.minute);
    if (wallDate < date || (wallDate === date && wallMin < targetMin)) lo = mid + 1;
    else hi = mid;
  }
  return new Date(hi + (ss || 0) * 1000);
}

/** Sunday-start week (Israel) containing `dateYmd` → { start, end } inclusive YMD. */
export function jerusalemWeekBounds(dateYmd: string): { start: string; end: string } {
  const [y, m, d] = dateYmd.split("-").map(Number);
  // Use noon UTC to avoid edge shifts when converting DOW
  const noon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  // Find Jerusalem DOW for that calendar day
  const dowName = new Intl.DateTimeFormat("en-US", {
    timeZone: GYM_TZ,
    weekday: "short",
  }).format(noon);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dow = map[dowName] ?? noon.getUTCDay();
  const start = new Date(Date.UTC(y, m - 1, d - dow, 12, 0, 0));
  const end = new Date(Date.UTC(y, m - 1, d - dow + 6, 12, 0, 0));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

/** SQL fragment helpers: week starting Sunday for a date expression. */
export const SQL_WEEK_START_SUNDAY = `(d - EXTRACT(DOW FROM d)::int)`;
