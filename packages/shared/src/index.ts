export type Role = "client" | "coach" | "admin";
export type UserStatus = "invited" | "active" | "inactive" | "deleted";
export type ClientType = "gym" | "online";
export type InviteStatus = "sent" | "opened" | "accepted" | "expired";
export type PlanKind = "period" | "punch";
export type MembershipStatus = "active" | "expired" | "cancelled" | "frozen";
export type BookingStatus = "confirmed" | "waitlist" | "cancelled" | "attended" | "no_show";
export type FoodOwner = "central" | "client" | "coach";
export type FoodLogSource = "menu" | "manual" | "text" | "photo";
export type MeasurementType = "weight" | "girth" | "steps" | "water";
export type PhotoAngle = "front" | "side" | "back" | "other";
export type TrackingReminderKind = "weigh_in" | "nutrition" | "girth";
export type TrackingReminderCadence = "daily" | "weekly" | "biweekly" | "monthly";
export type NotificationType =
  | "workout"
  | "meal"
  | "weight"
  | "measurement"
  | "photo"
  | "alert"
  | "book"
  | "cancel"
  | "buy"
  | "ok"
  | "invite"
  | "reminder";

export interface NutritionTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  clientId?: string | null;
  coachId?: string | null;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  details?: unknown;
}

export const HEALTH_DECLARATION_TEXT = `הצהרת בריאות – AVIVFIT
אני מצהיר/ה כי המידע שמסרתי נכון ומלא למיטב ידיעתי, וכי אין לי מגבלה רפואית המונעת פעילות גופנית.
אני מתחייב/ת לעדכן את המאמן בכל שינוי במצב הבריאותי.
אני מסכים/ה לעיבוד נתונים רפואיים ותזונתיים לצורך ליווי אימונים ותזונה בלבד.
גרסת טקסט: 2026-12-10-v1`;

/** Circumference areas (Hebrew) — Client App v1.0 MVP list. */
export const GIRTH_AREAS = [
  "חזה",
  "מותן",
  "טבור",
  "אגן",
  "בטן תחתונה",
  "צוואר",
] as const;

/** Legacy / extended labels kept for seeded demo data compatibility. */
export const GIRTH_AREAS_LEGACY = [
  "ירך",
  "זרוע",
  "ירכיים",
  "זרוע שמאל",
  "זרוע ימין",
  "ירך שמאל",
  "ירך ימין",
  "שוק",
] as const;

export const ALL_GIRTH_AREAS = [...GIRTH_AREAS, ...GIRTH_AREAS_LEGACY] as const;

export const DEFAULT_NOTIFICATION_PREFS = {
  meal_reminder: true,
  workout_reminder: true,
  class_reminder: true,
  waitlist_opened: true,
  membership_expiring: true,
  weekly_summary: true,
} as const;

export const BUSINESS_PREF_KEYS = [
  "nutrition_targets",
  "portion_split",
  "hide_meal_times",
  "hide_workout_days",
  "clients_choose_workout",
  "self_body_fat",
  "screenshot_protection",
] as const;
