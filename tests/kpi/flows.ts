/**
 * Documented UX flow constants for AVIVFIT KPI gates.
 * Keep in sync with docs/prototype.html / apps/web schedule + invite UX.
 */

/** Booking ≤3 taps: from Schedule with a day already selected, one control books. */
export const BOOKING_FLOW = {
  id: "booking-le-3-taps",
  description: "Schedule day selected → tap הרשמה (data-a=book)",
  tapsFromScheduleDaySelected: 1,
  maxTaps: 3,
  /** Prototype / web markers that must exist for one-tap book */
  bookButtonSelector: '[data-a="book"]',
  bookButtonLabel: "הרשמה",
  scheduleSourceFiles: [
    "apps/web/src/prototype.js",
    "docs/prototype.html",
  ],
} as const;

/**
 * Invite → home ≤ 3 minutes modeled as discrete user actions (not wall-clock).
 * Happy path after opening invite link.
 */
export const INVITE_HOME_ACTIONS = [
  "open_invite_link",
  "fill_profile_fields",
  "accept_health_declaration",
  "check_consent_medical",
  "check_consent_terms",
  "submit_signature_complete",
] as const;

export const INVITE_HOME_FLOW = {
  id: "invite-to-home-le-3-min",
  maxDiscreteActions: 6,
  actions: INVITE_HOME_ACTIONS,
} as const;

/** Weekly summary zero-typing: generate + send-all must exist (no coach typing required). */
export const WEEKLY_SUMMARY_ZERO_TYPING = {
  id: "weekly-summary-zero-typing",
  apiRouteFile: "apps/api/src/routes/coach-phase2.ts",
  generateRoute: "/coach/weekly-summaries/generate",
  sendAllRoute: "/coach/weekly-summaries/send-all",
  webHookFile: "apps/web/src/main.ts",
  webHookMarkers: ["genSummaries", "sendSummaries"],
  prototypeActionMarkers: ['data-a="sumgen"', "bcsendall", "bcall"],
} as const;
