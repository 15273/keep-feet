import { api, type SessionUser } from "./api";
import { API_BASE } from "./api-base";
import { apiUpload, compressImageFile, dataUrlToBlob } from "./api-upload";

export type Avivfit = {
  S: Record<string, unknown> & {
    role?: string;
    tab?: string;
    run?: string | null;
    booked: Set<string>;
    waitlist: Set<string>;
    program?: unknown[];
    member?: Record<string, unknown>;
    health?: { done: boolean; a: Record<string, unknown> };
    notifs?: unknown[];
    invoices?: unknown[];
    apiSchedule?: { days: string[]; byDate: Record<string, unknown[]> };
    day?: string | number;
    lg?: unknown;
    nc?: unknown;
    cd?: unknown;
    imp?: unknown;
    weeklySummaries?: unknown;
    apiCoachClasses?: unknown;
    liveHome?: {
      stepsYesterday?: number;
      stepsTarget?: number;
      waterToday?: number;
      waterTarget?: number;
      loggingStreak?: number;
      todayNutrition?: unknown;
      targets?: unknown;
      workoutsThisWeek?: number;
      workoutsPlan?: number;
      nextWorkout?: unknown;
      nextClass?: [string, string];
      nextClassMeta?: string;
      coach?: { name?: string; phone?: string | null; whatsappUrl?: string | null } | null;
      client?: { coach?: { name?: string; phone?: string | null; whatsappUrl?: string | null } | null };
    };
    weeklySummary?: unknown;
    weeklyWeeks?: unknown;
    membershipCard?: unknown;
    mysummary?: boolean;
    bcSel?: Record<string, boolean>;
    dashTiles?: unknown;
    cftag?: string;
    hideRoleSwitch?: boolean;
  };
  MEALS: Array<{
    n: string;
    t?: string;
    items: Array<Record<string, unknown> & { eaten?: boolean; _id?: string; alts?: unknown[]; k?: number; p?: number; c?: number; f?: number; n?: string }>;
  }>;
  EXTRA: unknown[];
  PROG: {
    weight: { vals: number[]; labs: string[] };
    steps: { vals: number[]; labs: string[]; goal?: number };
    water?: { label?: string; unit?: string; vals: number[]; labs: string[]; goal?: number };
    girth: { measures: Record<string, number[]>; labs: string[]; cur: string };
  };
  CL: Array<Record<string, unknown>>;
  FOODS: unknown[];
  LIB?: { ex: Array<Record<string, unknown>>; plans: Array<Record<string, unknown>>; products: Array<Record<string, unknown>> };
  render: (force?: boolean) => void;
  toast: (m: string) => void;
  notify?: (ty: string, txt: string, who?: string, cid?: string) => void;
  refreshTargets?: () => void;
  closeSheet?: () => void;
  setTargets?: (t: { k: number; p: number; c: number; f: number }) => void;
  showBanner?: (msg: string, retry?: boolean) => void;
  showSkeleton?: (on: boolean) => void;
  sheet?: (html: string) => void;
  bcSheet?: () => void;
};

function todayHe(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

async function loadWorkoutSetMap(logId: string) {
  const detail = await api<{
    exercises: Array<{
      id: string;
      exercise_id: string;
      sets: Array<{ id: string; set_index: number; weight: number; reps: number; done: boolean }>;
    }>;
  }>(`/client/workouts/${logId}`);
  const setIds: Record<string, string> = {};
  const logExerciseIds: Record<string, string> = {};
  const exerciseCodeByLogEx: Record<string, string> = {};
  detail.exercises.forEach((ex, ei) => {
    logExerciseIds[String(ei)] = ex.id;
    exerciseCodeByLogEx[ex.id] = ex.exercise_id;
    ex.sets.forEach((s) => {
      setIds[`${ei}-${s.set_index}`] = s.id;
    });
  });
  if (window.__API_MAP__) {
    window.__API_MAP__.setIds = setIds;
    window.__API_MAP__.logExerciseIds = logExerciseIds;
    window.__API_MAP__.exerciseCodeByLogEx = exerciseCodeByLogEx;
  }
}

export async function ensureWorkoutLog(A: Avivfit, programLocalId: string) {
  const map = window.__API_MAP__;
  if (!map) return;
  const prog = (A.S.program as Array<Record<string, unknown>>).find((p) => p.id === programLocalId);
  if (!prog?._serverId) return;
  if (map.workoutLogId) return map.workoutLogId;
  const r = await api<{ workoutLogId: string }>(`/client/workouts/${prog._serverId}/start`, {
    method: "POST",
  });
  map.workoutLogId = r.workoutLogId;
  await loadWorkoutSetMap(r.workoutLogId).catch(() => undefined);
  return r.workoutLogId;
}

export async function patchSet(
  ei: number,
  ri: number,
  patch: { weight?: number; reps?: number; done?: boolean },
) {
  const map = window.__API_MAP__;
  const logId = map?.workoutLogId;
  const setId = map?.setIds?.[`${ei}-${ri}`];
  if (!logId || !setId) return;
  await api(`/client/workouts/${logId}/sets/${setId}`, { method: "PATCH", json: patch });
}

export function wireOptimisticBooking(A: Avivfit, refreshSchedule: () => Promise<void>) {
  const rollbackToast = (msg: string) => A.toast(msg || "הפעולה נכשלה — שוחזר");

  window.__AVIVFIT_API__ = {
    ...(window.__AVIVFIT_API__ || {}),
    book: async (key) => {
      const id = window.__API_MAP__?.classKeyToId?.[key];
      if (!id) return A.toast("שיעור לא נמצא");
      const had = A.S.booked.has(key);
      const wasWait = A.S.waitlist.has(key);
      A.S.booked.add(key);
      A.S.waitlist.delete(key);
      A.render(true);
      A.toast("נרשמת לשיעור");
      try {
        const r = await api<{ ok: boolean; status: string; error?: string }>("/client/bookings", {
          method: "POST",
          json: { classId: id },
        });
        if ((r as { error?: string }).error) throw new Error((r as { error: string }).error);
        await refreshSchedule();
        if (r.status === "waitlist") {
          A.S.booked.delete(key);
          A.S.waitlist.add(key);
          A.toast("נוספת להמתנה");
        }
        A.render(true);
      } catch (err) {
        if (!had) A.S.booked.delete(key);
        if (wasWait) A.S.waitlist.add(key);
        await refreshSchedule().catch(() => undefined);
        A.render(true);
        rollbackToast((err as Error).message || "הרשמה נכשלה");
      }
    },
    wait: async (key) => {
      const id = window.__API_MAP__?.classKeyToId?.[key];
      if (!id) return;
      const prev = A.S.waitlist.has(key);
      A.S.waitlist.add(key);
      A.render(true);
      A.toast("נוספת לרשימת ההמתנה");
      try {
        await api("/client/bookings", { method: "POST", json: { classId: id, waitlist: true } });
        await refreshSchedule();
        A.render(true);
      } catch (err) {
        if (!prev) A.S.waitlist.delete(key);
        A.render(true);
        rollbackToast((err as Error).message || "המתנה נכשלה");
      }
    },
    unwait: async (key) => {
      const bookingId = window.__API_MAP__?.classKeyToBookingId?.[key];
      if (!bookingId) return;
      const prev = A.S.waitlist.has(key);
      A.S.waitlist.delete(key);
      A.render(true);
      try {
        await api(`/client/bookings/${bookingId}/cancel`, { method: "POST" });
        await refreshSchedule();
        A.render(true);
      } catch (err) {
        if (prev) A.S.waitlist.add(key);
        A.render(true);
        rollbackToast((err as Error).message || "ביטול נכשל");
      }
    },
    cancel: async (key) => {
      const bookingId = window.__API_MAP__?.classKeyToBookingId?.[key];
      if (!bookingId) return A.toast("הרשמה לא נמצאה");
      const had = A.S.booked.has(key);
      A.S.booked.delete(key);
      A.render(true);
      A.toast("ההרשמה בוטלה");
      try {
        await api(`/client/bookings/${bookingId}/cancel`, { method: "POST" });
        await refreshSchedule();
        A.render(true);
      } catch (err) {
        if (had) A.S.booked.add(key);
        A.render(true);
        rollbackToast((err as Error).message || "ביטול נכשל");
      }
    },
  };
}

export function wireExtendedActions(A: Avivfit) {
  const isAuthed = () => !!window.__API_MAP__?.user;

  // Persist set checkbox / weight / reps
  document.addEventListener(
    "click",
    async (e) => {
      if (!isAuthed()) return;
      const b = (e.target as HTMLElement).closest?.("[data-a]") as HTMLElement | null;
      if (!b) return;
      const a = b.dataset.a;
      const v = b.dataset.v;
      const role = window.__API_MAP__?.user?.role;

      try {
        if (role === "client") {
          if (a === "setdone" && v && A.S.run) {
            const [ei, ri] = v.split("-").map(Number);
            await ensureWorkoutLog(A, String(A.S.run)).catch(() => undefined);
            setTimeout(async () => {
              const prog = (A.S.program as Array<{ id: string; exs: Array<{ rows: Array<{ w: number; r: number; done: boolean }> }> }>).find(
                (p) => p.id === A.S.run,
              );
              const row = prog?.exs?.[ei]?.rows?.[ri];
              if (!row) return;
              await patchSet(ei, ri, { done: !!row.done, weight: +row.w || 0, reps: +row.r || 0 }).catch(() =>
                A.toast("שמירת סט לשרת נכשלה"),
              );
            }, 0);
          }
          if (a === "start" && A.S.run) {
            setTimeout(() => {
              ensureWorkoutLog(A, String(A.S.run)).catch((err) =>
                A.toast((err as Error).message || "פתיחת אימון נכשלה"),
              );
            }, 50);
          }
          if (a === "swap" && v && A.S.run) {
            const [eiStr, code] = v.split("|");
            const ei = +eiStr;
            const map = window.__API_MAP__;
            const logId = map?.workoutLogId;
            const logExerciseId = map?.logExerciseIds?.[String(ei)];
            const prog = (A.S.program as Array<Record<string, unknown>>).find((p) => p.id === A.S.run);
            const ex = (prog?.exs as Array<Record<string, unknown>>)?.[ei];
            const alts = (ex?.alternatives as Array<{ id: string; code: string }>) || [];
            const lib = (A as Avivfit).LIB?.ex?.find((x: Record<string, unknown>) => x.id === code);
            const newExerciseId =
              alts.find((x: { id: string; code: string }) => x.code === code)?.id ||
              (lib?._serverExerciseId as string) ||
              alts.find((x: { id: string; code: string }) => x.id === code)?.id;
            if (logId && logExerciseId && newExerciseId) {
              await api(`/client/workouts/${logId}/swap`, {
                method: "POST",
                json: { logExerciseId, newExerciseId },
              }).catch(() => A.toast("החלפה נשמרה מקומית — סנכרון לשרת נכשל"));
            }
          }
          if (a === "altpick" && v) {
            const [mi, ii, xi] = v.split("-").map(Number);
            const item = A.MEALS[mi]?.items?.[ii];
            const alt = (item?.alts as Array<Record<string, unknown>>)?.[xi];
            if (item?._id && alt?._id) {
              await api("/client/nutrition/swap-item", {
                method: "POST",
                json: { menuItemId: item._id, alternativeId: alt._id },
              }).catch(() => A.toast("החלפת מזון נשמרה מקומית — סנכרון נכשל"));
            }
          }
          if (a === "savefood") {
            setTimeout(async () => {
              const extra = A.EXTRA as Array<Record<string, unknown>>;
              const last = extra.at(-1);
              if (!last) return;
              try {
                const food = await api<{ food: { id: string } }>("/client/foods", {
                  method: "POST",
                  json: {
                    name: String(last.n),
                    kcalPer100g: Number(last.k) || 0,
                    proteinPer100g: Number(last.p) || 0,
                    carbsPer100g: Number(last.c) || 0,
                    fatPer100g: Number(last.f) || 0,
                  },
                });
                await api("/client/nutrition/ate", {
                  method: "POST",
                  json: {
                    name: String(last.n),
                    qtyG: 100,
                    kcal: Number(last.k) || 0,
                    protein: Number(last.p) || 0,
                    carbs: Number(last.c) || 0,
                    fat: Number(last.f) || 0,
                    eaten: true,
                    source: "manual",
                    foodId: food.food.id,
                  },
                });
              } catch {
                A.toast("שמירת מזון לשרת נכשלה");
              }
            }, 80);
          }
          if (a === "lgcalc") {
            setTimeout(async () => {
              const lg = A.S.lg as { text?: string; items?: unknown[]; miss?: unknown[] } | undefined;
              const text = String(lg?.text || "").trim();
              if (!text) return;
              try {
                const r = await api<{
                  items?: Array<{ name: string; qtyG: number; kcal: number; protein: number; carbs: number; fat: number; foodId?: string; guess?: boolean }>;
                  miss?: string[];
                  parsed?: Array<{ name: string; qty_g: number; kcal: number; protein: number; carbs: number; fat: number }>;
                }>("/client/nutrition/parse-text", { method: "POST", json: { text } });
                A.toast("פוענח בשרת");
                // keep local parser results; server path validates connectivity
                void r;
              } catch {
                A.toast("פענוח בשרת נכשל — משתמש בפענוח מקומי");
              }
            }, 0);
          }
          if (a === "lgsave") {
            setTimeout(async () => {
              const extras = A.EXTRA as Array<Record<string, unknown>>;
              const recent = extras.slice(-8);
              for (const it of recent) {
                if (!it.eaten) continue;
                await api("/client/nutrition/ate", {
                  method: "POST",
                  json: {
                    name: String(it.n),
                    qtyG: 100,
                    kcal: Number(it.k) || 0,
                    protein: Number(it.p) || 0,
                    carbs: Number(it.c) || 0,
                    fat: Number(it.f) || 0,
                    eaten: true,
                    source: "text",
                  },
                }).catch(() => undefined);
              }
            }, 80);
          }
          if (a === "eat" || a === "eatmeal") {
            // optimistic already in prototype; rollback toast if sync fails
            setTimeout(async () => {
              try {
                for (const meal of A.MEALS) {
                  for (const item of meal.items) {
                    if (item._id) {
                      await api("/client/nutrition/ate", {
                        method: "POST",
                        json: {
                          menuItemId: item._id,
                          mealName: meal.n,
                          name: item.n,
                          qtyG: 100,
                          kcal: item.k,
                          protein: item.p,
                          carbs: item.c,
                          fat: item.f,
                          eaten: !!item.eaten,
                          source: "menu",
                        },
                      });
                    }
                  }
                }
              } catch {
                A.toast("סנכרון אכילה נכשל — בדוק חיבור");
              }
            }, 0);
          }
          if (a === "lgphoto") {
            // stub path until photo-meal API lands
            setTimeout(async () => {
              try {
                await api("/client/nutrition/photo-meal", { method: "POST", json: { note: "stub" } });
              } catch (err) {
                const st = (err as Error & { status?: number }).status;
                if (st === 404 || st === 405 || !st) {
                  A.toast("זיהוי ארוחה מתמונה עדיין לא זמין בשרת");
                } else {
                  A.toast((err as Error).message || "שגיאה בזיהוי תמונת ארוחה");
                }
              }
            }, 0);
          }
          if ((a === "imgpick" && v === "cphoto0") || a === "lgbody") {
            // prototype adds local photo; upload when data URL appears
            setTimeout(() => uploadLatestBodyPhoto(A), 120);
          }
          if (a === "mysummary" || a === "wsumweek") {
            e.preventDefault();
            const period = a === "wsumweek" && v ? String(v).split("|") : null;
            setTimeout(() => fetchClientWeeklySummary(A, period).catch(() => undefined), 0);
          }
          if (a === "addwater") {
            setTimeout(() => postAddWater(A).catch(() => undefined), 40);
          }
        }

        if (a === "cdnutperiod" || a === "nutperiod") {
          setTimeout(() => refreshNutritionReport(A), 0);
        }

        if (role === "coach" || role === "admin") {
          if (a === "savenc") {
            setTimeout(() => createClientFromSheet(A), 0);
          }
          if (a === "cdopen" && v) {
            setTimeout(() => hydrateClientDetail(A, v).catch(() => undefined), 0);
          }
          if (a === "cdtarget") {
            setTimeout(() => saveCoachTargets(A), 0);
          }
          if (a === "cdaddw") {
            setTimeout(() => saveCoachWeighIn(A), 80);
          }
          if (a === "cdaddg") {
            setTimeout(() => saveCoachGirth(A), 80);
          }
          if (a === "cdheight") {
            setTimeout(() => saveCoachHeight(A), 0);
          }
          if (a === "cdremind" && v) {
            setTimeout(() => saveCoachReminder(A, v), 0);
          }
          if (a === "nutcsv") {
            e.preventDefault();
            e.stopPropagation();
            downloadNutritionCsv(A);
          }
          if (a === "delextra" && v != null) {
            setTimeout(() => deleteExtraLog(A, Number(v)), 0);
          }
          if (a === "saveextra" && v != null) {
            setTimeout(() => patchExtraLog(A, Number(v)), 80);
          }
          if (a === "attend" && v) {
            setTimeout(() => openLiveAttendance(A, v), 0);
          }
          if (a === "liimport") {
            setTimeout(() => importExercisesApi(A), 200);
          }
          if (a === "impapply") {
            setTimeout(() => importMenuApi(A), 80);
          }
          if (a === "exportcsv") {
            e.preventDefault();
            e.stopPropagation();
            downloadExportCsv(A);
          }
          if (a === "brandup") {
            e.preventDefault();
            const kind = (v === "splash" || v === "gallery" ? v : "logo") as "logo" | "splash" | "gallery";
            pickAndUploadBranding(A, kind);
          }
          if (a === "brandingui") {
            e.preventDefault();
            showBrandingUi(A);
          }
          if (a === "brandsave") {
            e.preventDefault();
            const name = (document.getElementById("br-name") as HTMLInputElement | null)?.value?.trim();
            const sub = (document.getElementById("br-sub") as HTMLInputElement | null)?.value?.trim();
            api("/admin/settings", {
              method: "PATCH",
              json: { brandName: name || undefined, brandSubline: sub || undefined },
            })
              .then(() => A.toast("המיתוג נשמר"))
              .catch((err) => A.toast((err as Error).message || "שמירת מיתוג נכשלה"));
          }
          if (a === "permsui") {
            e.preventDefault();
            showPermissionsUi(A);
          }
          if (a === "exportclient" && v) {
            e.preventDefault();
            downloadClientExport(A, v);
          }
          if (a === "sumgen") {
            // handled by __AVIVFIT_API__ but refresh sheet after
          }
          if (a === "bcsendall" || a === "bcall") {
            // handled by API hook
          }
          if (a === "cdfreeze") {
            setTimeout(() => freezeMembershipApi(A).catch(() => undefined), 0);
          }
          if (a === "billingui") {
            e.preventDefault();
            showBillingUi(A);
          }
          if (a === "paylinkui") {
            e.preventDefault();
            showPayLinkUi(A);
          }
          if (a === "recordpay" && v) {
            e.preventDefault();
            api(`/coach/billing/${v}/record-payment`, { method: "POST", json: {} })
              .then(() => {
                A.toast("התשלום נרשם");
                showBillingUi(A);
              })
              .catch((err) => A.toast((err as Error).message || "רישום תשלום נכשל"));
          }
          if (a === "setpaylink" && v) {
            e.preventDefault();
            const url = window.prompt("קישור תשלום (URL)");
            if (url === null) return;
            const [kind, id] = String(v).split(":");
            const endpoint =
              kind === "prod" ? `/admin/products/${id}/payment-link` : `/admin/plans/${id}/payment-link`;
            const serverId =
              kind === "prod"
                ? window.__API_MAP__?.productServerIds?.[id] || id
                : window.__API_MAP__?.planServerIds?.[id] || id;
            const ep =
              kind === "prod"
                ? `/admin/products/${serverId}/payment-link`
                : `/admin/plans/${serverId}/payment-link`;
            void endpoint;
            api(ep, { method: "PATCH", json: { paymentLinkUrl: url || null } })
              .then(() => A.toast("קישור התשלום נשמר"))
              .catch((err) => A.toast((err as Error).message || "שמירת קישור נכשלה"));
          }
        }
        if (a === "retryhydrate") {
          location.reload();
        }
      } catch (err) {
        console.warn("wire action", a, err);
        A.toast((err as Error).message || "שמירה לשרת נכשלה");
      }
    },
    true,
  );

  document.addEventListener(
    "change",
    async (e) => {
      if (!isAuthed() || window.__API_MAP__?.user?.role !== "client") return;
      const t = e.target as HTMLInputElement;
      if (!t) return;
      if (t.dataset.w || t.dataset.r) {
        const key = t.dataset.w || t.dataset.r;
        if (!key || !A.S.run) return;
        const [ei, ri] = key.split("-").map(Number);
        const prog = (A.S.program as Array<{ id: string; exs: Array<{ rows: Array<{ w: number; r: number; done: boolean }> }> }>).find(
          (p) => p.id === A.S.run,
        );
        const row = prog?.exs?.[ei]?.rows?.[ri];
        if (!row) return;
        await ensureWorkoutLog(A, String(A.S.run)).catch(() => undefined);
        await patchSet(ei, ri, { weight: +row.w || 0, reps: +row.r || 0, done: !!row.done }).catch(() => undefined);
      }
      if ((t as HTMLInputElement).id === "lg-f" && (t as HTMLInputElement).files?.[0]) {
        const file = (t as HTMLInputElement).files![0];
        try {
          const blob = await compressImageFile(file, 700);
          const form = new FormData();
          form.append("file", blob, "meal.jpg");
          form.append("photo", blob, "meal.jpg");
          await apiUpload("/client/nutrition/photo-meal", form);
          A.toast("התמונה נשלחה לזיהוי");
        } catch (err) {
          const st = (err as Error & { status?: number }).status;
          if (st === 404 || st === 405) A.toast("זיהוי ארוחה מתמונה עדיין לא זמין בשרת");
          else A.toast((err as Error).message || "שליחת תמונת ארוחה נכשלה");
        }
      }
    },
    true,
  );
}

async function uploadLatestBodyPhoto(A: Avivfit) {
  const photos = (A.CL[0]?.photos as Array<{ u: string; d?: string }>) || [];
  const last = photos[0];
  if (!last?.u?.startsWith("data:")) return;
  try {
    const blob = dataUrlToBlob(last.u);
    const form = new FormData();
    form.append("file", blob, "body.jpg");
    form.append("angle", "front");
    const r = await apiUpload<{ photo?: { id: string; taken_on?: string }; id?: string }>("/client/photos", form);
    last.d = todayHe();
    (last as { _serverId?: string })._serverId = r.photo?.id || r.id;
    A.toast("התמונה הועלתה לשרת");
  } catch (err) {
    A.toast((err as Error).message || "העלאת תמונה נכשלה");
  }
}

async function createClientFromSheet(A: Avivfit) {
  const nc = A.S.nc as { n?: string; email?: string; phone?: string } | null;
  // prototype already pushed local; if still open, POST from fields
  const name = nc?.n?.trim() || String((document.getElementById("nc-n") as HTMLInputElement | null)?.value || "").trim();
  const email = (nc?.email || String((document.getElementById("nc-e") as HTMLInputElement | null)?.value || "")).trim();
  const phone = (nc?.phone || String((document.getElementById("nc-p") as HTMLInputElement | null)?.value || "")).trim();
  if (!name || !email) return;
  try {
    const r = await api<{ clientId: string; code: string; link: string }>("/coach/clients", {
      method: "POST",
      json: { name, email, phone: phone || undefined, sendEmail: true },
    });
    // replace last local invited client id if demo id
    const last = A.CL.at(-1);
    if (last && last.invited) {
      last.id = r.clientId;
      last.code = r.code;
      last._server = true;
    }
    A.toast("הלקוח נוצר בשרת וההזמנה נשלחה");
    A.render(true);
  } catch (err) {
    A.toast((err as Error).message || "יצירת לקוח בשרת נכשלה");
  }
}

async function hydrateClientDetail(A: Avivfit, id: string) {
  try {
    const r = await api<{
      client: Record<string, unknown> & {
        name?: string;
        email?: string;
        phone?: string;
        target_kcal?: number;
        target_protein?: number;
        target_carbs?: number;
        target_fat?: number;
        notes?: string;
        height_cm?: number;
      };
      membership: { plan_name?: string; ends_at?: string; status?: string } | null;
      programs: Array<{ id: string; name: string; day_label: string; status: string }>;
      weight: Array<{ logged_on: string; value: string }>;
      recentMeals: Array<{ logged_on: string; kcal: number }>;
      photos: Array<{ id: string; taken_on: string; angle: string }>;
    }>(`/coach/clients/${id}`);
    const c = A.CL.find((x: Record<string, unknown>) => x.id === id);
    if (!c) return;
    c.n = r.client.name || c.n;
    c.email = r.client.email || c.email;
    c.phone = r.client.phone || c.phone;
    c.notes = r.client.notes || c.notes || "";
    if (r.client.height_cm) c.height = Number(r.client.height_cm);
    c.target = {
      k: Number(r.client.target_kcal) || 0,
      p: Number(r.client.target_protein) || 0,
      c: Number(r.client.target_carbs) || 0,
      f: Number(r.client.target_fat) || 0,
    };
    if (r.membership?.ends_at) {
      c.until = String(r.membership.ends_at).slice(0, 10).split("-").reverse().join("/");
    }
    if (r.weight?.length) {
      c.wt = r.weight.map((w) => Number(w.value)).reverse();
      c.wl = r.weight.map((w) => w.logged_on.slice(5)).reverse();
    }
    if (r.recentMeals?.length) {
      const byDay = r.recentMeals.map((m) => Math.round(Number(m.kcal) || 0));
      while (byDay.length < 7) byDay.unshift(0);
      c.kcal = byDay.slice(-7);
    }
    c._detail = r;
    c._server = true;

    try {
      const period = String(
        ((A.S.cd as { nutPeriod?: string } | null)?.nutPeriod || A.S.nutPeriod || "week") as string,
      );
      const rep = await api<{ report: Record<string, unknown> }>(
        `/coach/clients/${id}/nutrition/report?period=${encodeURIComponent(period)}`,
      );
      c.nutReport = rep.report;
      A.S.nutReport = rep.report;
    } catch {
      /* optional */
    }

    try {
      const prog = await api<{
        weight: Array<{ value: number; bodyFatPct?: number | null; logged_on: string }>;
        girths: Array<{ area: string; value: string; logged_on: string }>;
        heightCm?: number | null;
      }>(`/coach/clients/${id}/progress`);
      if (prog.heightCm) c.height = prog.heightCm;
      if (prog.weight?.length) {
        c.wt = prog.weight.map((w) => Number(w.value));
        c.wl = prog.weight.map((w) => String(w.logged_on).slice(0, 10));
        c.bfVals = prog.weight
          .filter((w) => w.bodyFatPct != null && Number(w.bodyFatPct) > 0)
          .map((w) => Number(w.bodyFatPct));
        c.bfLabs = prog.weight
          .filter((w) => w.bodyFatPct != null && Number(w.bodyFatPct) > 0)
          .map((w) => String(w.logged_on).slice(0, 10));
      }
      if (prog.girths?.length) {
        const g: Record<string, number[]> = {};
        const gl: Record<string, string[]> = {};
        for (const row of prog.girths) {
          g[row.area] = g[row.area] || [];
          gl[row.area] = gl[row.area] || [];
          g[row.area].push(Number(row.value));
          gl[row.area].push(String(row.logged_on).slice(0, 10));
        }
        c.girth = g;
        c.girthLabs = gl;
      }
    } catch {
      /* optional */
    }

    A.render(true);
  } catch (err) {
    A.toast((err as Error).message || "טעינת פרטי לקוח נכשלה");
  }
}

async function saveCoachTargets(A: Avivfit) {
  const c = A.CL.find((x: Record<string, unknown>) => x.id === (A.S.cd as { id?: string } | null)?.id);
  if (!c?._server && !c?.id) return;
  const body = {
    kcal: +((document.getElementById("tk") as HTMLInputElement)?.value || 0),
    protein: +((document.getElementById("tp") as HTMLInputElement)?.value || 0),
    carbs: +((document.getElementById("tc") as HTMLInputElement)?.value || 0),
    fat: +((document.getElementById("tf") as HTMLInputElement)?.value || 0),
  };
  A.toast("שמירה לשרת…");
  try {
    await api(`/coach/clients/${c!.id}/targets`, { method: "PATCH", json: body });
    A.toast("היעדים נשמרו בשרת");
  } catch (err) {
    const st = (err as Error & { status?: number }).status;
    if (st === 404) A.toast("שמירה לשרת — היעד עדיין לא נתמך (404)");
    else A.toast((err as Error).message || "שמירת יעדים נכשלה");
  }
}

function currentCoachClientId(A: Avivfit): string | null {
  return ((A.S.cd as { id?: string } | null)?.id as string) || null;
}

async function saveCoachWeighIn(A: Avivfit) {
  const id = currentCoachClientId(A);
  if (!id) return;
  const w = parseFloat(
    ((document.getElementById("cdw") as HTMLInputElement)?.value || "").replace(",", "."),
  );
  if (!(w > 20 && w < 400)) return;
  const bfRaw = (document.getElementById("cdbf") as HTMLInputElement)?.value;
  const bf = bfRaw ? parseFloat(bfRaw.replace(",", ".")) : NaN;
  try {
    await api(`/coach/clients/${id}/measurements`, {
      method: "POST",
      json: {
        mtype: "weight",
        value: w,
        ...(bf > 0 && bf < 70 ? { bodyFatPct: bf } : {}),
      },
    });
    A.toast("שקילה נשמרה בשרת");
    await hydrateClientDetail(A, id);
  } catch (err) {
    A.toast((err as Error).message || "שמירת שקילה נכשלה");
  }
}

async function saveCoachGirth(A: Avivfit) {
  const id = currentCoachClientId(A);
  if (!id) return;
  const area = String((A.S.cd as { m?: string } | null)?.m || "");
  const g = parseFloat(
    ((document.getElementById("cdg") as HTMLInputElement)?.value || "").replace(",", "."),
  );
  if (!(g > 0 && g < 300) || !area) return;
  try {
    await api(`/coach/clients/${id}/measurements`, {
      method: "POST",
      json: { mtype: "girth", area, value: g },
    });
    A.toast("היקף נשמר בשרת");
    await hydrateClientDetail(A, id);
  } catch (err) {
    A.toast((err as Error).message || "שמירת היקף נכשלה");
  }
}

async function saveCoachHeight(A: Avivfit) {
  const id = currentCoachClientId(A);
  if (!id) return;
  const heightCm = parseFloat(
    ((document.getElementById("cdh") as HTMLInputElement)?.value || "").replace(",", "."),
  );
  if (!(heightCm >= 100 && heightCm <= 250)) return;
  try {
    await api(`/coach/clients/${id}/height`, { method: "PATCH", json: { heightCm } });
    A.toast("גובה נשמר");
  } catch (err) {
    A.toast((err as Error).message || "שמירת גובה נכשלה");
  }
}

async function saveCoachReminder(A: Avivfit, kind: string) {
  const id = currentCoachClientId(A);
  if (!id) return;
  const cadence = kind === "nutrition" ? "daily" : kind === "girth" ? "biweekly" : "weekly";
  try {
    await api(`/coach/clients/${id}/reminders`, {
      method: "POST",
      json: { kind, cadence, weekday: 0, hourLocal: 9, enabled: true },
    });
    A.toast("התזכורת נשמרה");
  } catch (err) {
    A.toast((err as Error).message || "שמירת תזכורת נכשלה");
  }
}

async function refreshNutritionReport(A: Avivfit) {
  const role = A.S.role;
  const period = String(
    ((A.S.cd as { nutPeriod?: string } | null)?.nutPeriod || A.S.nutPeriod || "week") as string,
  );
  try {
    if (role === "coach" || role === "admin") {
      const id = currentCoachClientId(A);
      if (!id) return;
      const r = await api<{ report: Record<string, unknown> }>(
        `/coach/clients/${id}/nutrition/report?period=${encodeURIComponent(period)}`,
      );
      const c = A.CL.find((x) => x.id === id);
      if (c) c.nutReport = r.report;
      A.S.nutReport = r.report;
    } else {
      const r = await api<{ report: Record<string, unknown> }>(
        `/client/nutrition/report?period=${encodeURIComponent(period)}`,
      );
      A.S.nutReport = r.report;
    }
    A.render(true);
  } catch {
    /* keep local */
  }
}

async function downloadNutritionCsv(A: Avivfit) {
  const role = A.S.role;
  const period = String(
    ((A.S.cd as { nutPeriod?: string } | null)?.nutPeriod || A.S.nutPeriod || "week") as string,
  );
  const path =
    role === "coach" || role === "admin"
      ? `/coach/clients/${currentCoachClientId(A)}/nutrition/report.csv?period=${encodeURIComponent(period)}`
      : `/client/nutrition/report.csv?period=${encodeURIComponent(period)}`;
  try {
    const token = localStorage.getItem("avivfit_token");
    const res = await fetch(`${API_BASE}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error("ייצוא נכשל");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `nutrition-${period}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    A.toast("הקובץ הורד");
  } catch (err) {
    A.toast((err as Error).message || "ייצוא CSV נכשל");
  }
}

async function deleteExtraLog(A: Avivfit, index: number) {
  const extras = A.EXTRA as Array<Record<string, unknown>>;
  const it = extras[index];
  if (!it) return;
  const logId = it._logId as string | undefined;
  if (logId) {
    try {
      await api(`/client/nutrition/logs/${logId}`, { method: "DELETE" });
    } catch (err) {
      A.toast((err as Error).message || "מחיקה מהשרת נכשלה");
      return;
    }
  }
}

async function patchExtraLog(A: Avivfit, index: number) {
  const extras = A.EXTRA as Array<Record<string, unknown>>;
  const it = extras[index];
  if (!it?._logId) return;
  try {
    await api(`/client/nutrition/logs/${it._logId}`, {
      method: "PATCH",
      json: {
        name: String(it.n),
        qtyG: Number(it.qtyG) || 100,
        kcal: Number(it.k) || 0,
        protein: Number(it.p) || 0,
        carbs: Number(it.c) || 0,
        fat: Number(it.f) || 0,
      },
    });
  } catch (err) {
    A.toast((err as Error).message || "עדכון בשרת נכשל");
  }
}

async function openLiveAttendance(A: Avivfit, key: string) {
  const classId = window.__API_MAP__?.coachClassKeyToId?.[key];
  if (!classId) return; // keep prototype sheet
  try {
    const r = await api<{
      roster: Array<{ id: string; name: string; attendance: boolean | null; status: string }>;
    }>(`/coach/classes/${classId}/roster`);
    const rows = r.roster
      .map(
        (row) =>
          `<div class="item"><div class="nm">${row.name}</div><button class="chk" data-a="attapi" data-v="${classId}|${row.id}" aria-pressed="${row.attendance ? "true" : "false"}" aria-label="נכח">✓</button></div>`,
      )
      .join("");
    A.sheet?.(
      `<h3>נוכחות</h3>${rows || '<div class="muted">אין נרשמים</div>'}<button class="btn" data-a="closesheet">סגירה</button>`,
    );
  } catch {
    /* keep demo sheet */
  }
}

// attendance API clicks
document.addEventListener(
  "click",
  async (e) => {
    const b = (e.target as HTMLElement).closest?.("[data-a=attapi]") as HTMLElement | null;
    if (!b) return;
    const [classId, bookingId] = (b.dataset.v || "").split("|");
    const pressed = b.getAttribute("aria-pressed") === "true";
    const next = !pressed;
    b.setAttribute("aria-pressed", String(next));
    try {
      await api(`/coach/classes/${classId}/attendance`, {
        method: "POST",
        json: { bookingId, attended: next },
      });
    } catch (err) {
      b.setAttribute("aria-pressed", String(pressed));
      window.__AVIVFIT__?.toast((err as Error).message || "עדכון נוכחות נכשל");
    }
  },
  true,
);

async function importExercisesApi(A: Avivfit) {
  const jf = (document.getElementById("li-j") as HTMLInputElement | null)?.files?.[0];
  if (!jf) return;
  try {
    const data = JSON.parse(await jf.text());
    const exercises = Array.isArray(data) ? data : data.exercises || [];
    await api("/coach/import/exercises", { method: "POST", json: { exercises } });
    A.toast("ייבוא תרגילים לשרת הושלם");
  } catch (err) {
    A.toast((err as Error).message || "ייבוא לשרת נכשל — נשמר מקומית");
  }
}

async function importMenuApi(A: Avivfit) {
  const c = A.CL.find((x: Record<string, unknown>) => x.id === (A.S.cd as { id?: string } | null)?.id);
  const text = String((A.S.imp as { text?: string } | undefined)?.text || "");
  if (!c?._server || !text) return;
  try {
    await api("/coach/import/menu", {
      method: "POST",
      json: { clientId: c.id, csv: text, mode: (A.S.imp as { mode?: string }).mode || "replace" },
    });
    A.toast("התפריט יובא לשרת");
  } catch (err) {
    const st = (err as Error & { status?: number }).status;
    if (st === 404) A.toast("שמירה לשרת — ייבוא תפריט עדיין לא זמין");
    else A.toast((err as Error).message || "ייבוא תפריט לשרת נכשל");
  }
}

async function downloadExportCsv(A: Avivfit) {
  try {
    const t = localStorage.getItem("avivfit_token");
    const res = await fetch(`${API_BASE}/admin/clients/export.csv`, {
      headers: t ? { Authorization: `Bearer ${t}` } : {},
      credentials: /^https?:\/\//i.test(API_BASE) ? "include" : "same-origin",
    });
    if (!res.ok) throw new Error(res.status === 403 ? "אין הרשאת אדמין לייצוא" : "ייצוא נכשל");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "avivfit-clients.csv";
    a.click();
    A.toast("קובץ CSV של כל הלקוחות הורד");
  } catch (err) {
    A.toast((err as Error).message || "ייצוא CSV נכשל");
  }
}

async function downloadClientExport(A: Avivfit, clientId: string) {
  try {
    const data = await api<Record<string, unknown>>(`/admin/clients/${clientId}/export`);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `avivfit-client-${clientId}.json`;
    a.click();
    A.toast("ייצוא מלא של הלקוח הורד");
  } catch (err) {
    A.toast((err as Error).message || "ייצוא לקוח נכשל — נדרשת הרשאת אדמין");
  }
}

function pickAndUploadBranding(A: Avivfit, kind: "logo" | "splash" | "gallery" = "logo") {
  const i = document.createElement("input");
  i.type = "file";
  i.accept = "image/*";
  i.onchange = async () => {
    const f = i.files?.[0];
    if (!f) return;
    try {
      const blob = await compressImageFile(f, kind === "gallery" ? 1200 : 700);
      const form = new FormData();
      form.append("file", blob, `${kind}.jpg`);
      form.append("kind", kind);
      await apiUpload("/admin/branding/upload", form);
      const labels = { logo: "לוגו", splash: "מסך פתיחה", gallery: "תמונת גלריה" } as const;
      A.toast(`${labels[kind]} הועלה בהצלחה`);
      await showBrandingUi(A);
    } catch (err) {
      A.toast((err as Error).message || "העלאת מיתוג נכשלה");
    }
  };
  i.click();
}

async function showBrandingUi(A: Avivfit) {
  try {
    const r = await api<{
      settings: {
        brand_name?: string;
        brand_subline?: string;
        logoUrl?: string | null;
        splashUrl?: string | null;
        galleryUrls?: string[];
        cancel_cutoff_minutes?: number;
      };
    }>("/admin/settings");
    const s = r.settings || {};
    const gal = (s.galleryUrls || [])
      .map(
        (u, i) =>
          `<div class="gi"><img src="${u}" alt="גלריה ${i + 1}"><span class="small muted">#${i + 1}</span></div>`,
      )
      .join("");
    A.sheet?.(
      `<h3>מיתוג המועדון</h3>
      <div class="small muted">לוגו, מסך פתיחה וגלריה (M26). התמונות נשמרות בשרת.</div>
      <div class="field"><label>שם מותג</label><input id="br-name" value="${(s.brand_name || "AVIVFIT").replace(/"/g, "&quot;")}"></div>
      <div class="field"><label>תת־כותרת</label><input id="br-sub" value="${(s.brand_subline || "").replace(/"/g, "&quot;")}"></div>
      <section class="card"><b>לוגו</b>${s.logoUrl ? `<img class="pimg" src="${s.logoUrl}" alt="לוגו">` : '<div class="muted small">לא הועלה לוגו</div>'}
        <button class="btn soft" data-a="brandup" data-v="logo">העלאת לוגו</button></section>
      <section class="card"><b>מסך פתיחה</b>${s.splashUrl ? `<img class="pimg" src="${s.splashUrl}" alt="ספלאש">` : '<div class="muted small">לא הועלתה תמונת פתיחה</div>'}
        <button class="btn soft" data-a="brandup" data-v="splash">העלאת ספלאש</button></section>
      <section class="card"><b>גלריה</b>${gal || '<div class="muted small">הגלריה ריקה</div>'}
        <button class="btn soft" data-a="brandup" data-v="gallery">הוספה לגלריה</button></section>
      <button class="btn" data-a="brandsave">שמירת טקסט מיתוג</button>
      <button class="btn ghost" data-a="closesheet">סגירה</button>`,
    );
  } catch (err) {
    A.toast((err as Error).message || "טעינת מיתוג נכשלה — ודאו שיש הרשאת אדמין");
  }
}

const PERM_LABELS: Array<[string, string]> = [
  ["can_edit_library", "עריכת ספריית תרגילים"],
  ["can_edit_menus", "עריכת תפריטים"],
  ["can_edit_programs", "עריכת תוכניות אימון"],
  ["can_manage_classes", "ניהול לוח זמנים"],
  ["can_manage_memberships", "ניהול מנויים"],
  ["can_send_summaries", "שליחת סיכומים שבועיים"],
  ["can_invite_clients", "הזמנת לקוחות"],
  ["can_view_finance", "צפייה בפיננסים"],
  ["can_manage_shop", "ניהול חנות"],
];

async function showPermissionsUi(A: Avivfit) {
  try {
    const r = await api<{
      coaches: Array<Record<string, unknown> & { id: string; name: string; email: string }>;
    }>("/admin/coaches");
    const rows = (r.coaches || [])
      .map((c) => {
        const checks = PERM_LABELS.map(([key, label]) => {
          const val = c[key];
          const on = val === undefined || val === null ? !key.includes("finance") && !key.includes("shop") : !!val;
          return `<label class="row" style="gap:8px"><input type="checkbox" data-perm="${c.id}|${key}" ${on ? "checked" : ""}> ${label}</label>`;
        }).join("");
        return `<div class="card"><b>${c.name}</b><div class="small muted" dir="ltr">${c.email}</div>${checks}
          <button class="btn sm" data-a="permsave" data-v="${c.id}">שמירת הרשאות</button></div>`;
      })
      .join("");
    A.sheet?.(
      `<h3>הרשאות מאמנים</h3>
      <div class="small muted">הגדירו מה כל מאמן יכול לראות ולערוך (M27).</div>
      ${rows || '<div class="card muted" style="text-align:center">אין מאמנים במערכת</div>'}
      <button class="btn ghost" data-a="closesheet">סגירה</button>`,
    );
  } catch (err) {
    A.toast((err as Error).message || "טעינת הרשאות נכשלה — ודאו שיש הרשאת אדמין");
  }
}

document.addEventListener(
  "click",
  async (e) => {
    const b = (e.target as HTMLElement).closest?.("[data-a=permsave]") as HTMLElement | null;
    if (!b?.dataset.v) return;
    const id = b.dataset.v;
    const boxes = Array.from(document.querySelectorAll(`[data-perm^="${id}|"]`)) as HTMLInputElement[];
    const body: Record<string, boolean> = {};
    for (const box of boxes) {
      const key = (box.dataset.perm || "").split("|")[1];
      const camel = key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
      body[camel] = box.checked;
    }
    try {
      await api(`/admin/coaches/${id}/permissions`, { method: "PUT", json: body });
      window.__AVIVFIT__?.toast("ההרשאות נשמרו");
    } catch (err) {
      window.__AVIVFIT__?.toast((err as Error).message || "שמירת הרשאות נכשלה");
    }
  },
  true,
);

async function hydrateOfflineFoods(A: Avivfit) {
  try {
    const res = await fetch("/foods/seed.json", { cache: "force-cache" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      foods?: Array<{
        name: string;
        kcal: number;
        p: number;
        c: number;
        fat: number;
        unit_name?: string;
        unit_grams?: number;
      }>;
    };
    if (!data.foods?.length) return;
    A.FOODS.length = 0;
    for (const f of data.foods) {
      (A.FOODS as unknown[]).push([
        f.name,
        Number(f.kcal),
        Number(f.p),
        Number(f.c),
        Number(f.fat),
        f.unit_name || "",
        Number(f.unit_grams) || 0,
      ]);
    }
  } catch {
    /* ignore */
  }
}

export async function hydrateFoods(A: Avivfit, q?: string) {
  try {
    const qs = new URLSearchParams();
    if (q?.trim()) qs.set("q", q.trim());
    qs.set("limit", q?.trim() ? "40" : "100");
    const r = await api<{
      foods: Array<{
        id: string;
        name: string;
        kcal_per_100g: string | number;
        protein_per_100g: string | number;
        carbs_per_100g: string | number;
        fat_per_100g: string | number;
        unit_name?: string;
        unit_grams?: number;
      }>;
    }>(`/client/foods?${qs.toString()}`);
    if (r.foods?.length) {
      const mapped = r.foods.map((f) => [
        f.name,
        Number(f.kcal_per_100g),
        Number(f.protein_per_100g),
        Number(f.carbs_per_100g),
        Number(f.fat_per_100g),
        f.unit_name || "",
        Number(f.unit_grams) || 0,
        f.id,
      ]);
      A.FOODS.length = 0;
      mapped.forEach((row) => (A.FOODS as unknown[]).push(row));
      return;
    }
  } catch {
    /* fall through to offline seed */
  }
  await hydrateOfflineFoods(A);
}

type LibExRow = {
  id: string;
  n: string;
  en: string;
  m: string;
  eq: string;
  an: string;
  w: number;
  sets: number;
  reps: string;
  rest: number;
  hist: number[];
  how: string[];
  bw: boolean;
  primary: string[];
  secondary: string[];
  credit?: string;
  oed_id?: string;
};

function libExArray(A: Avivfit): LibExRow[] | null {
  const proto = window.__AVIVFIT__ as unknown as { LIB?: { ex: LibExRow[] } };
  const lib = (A.LIB?.ex || proto?.LIB?.ex) as LibExRow[] | undefined;
  if (!lib) return null;
  if (!A.LIB) A.LIB = { ex: lib, plans: [], products: [] };
  return lib;
}

function upsertLibExercises(lib: LibExRow[], rows: LibExRow[]) {
  const byId = new Map(lib.map((x) => [String(x.id), x]));
  for (const row of rows) {
    const existing = byId.get(row.id);
    if (existing) Object.assign(existing, row);
    else {
      lib.push(row);
      byId.set(row.id, row);
    }
  }
}

/** Load full OED library from public JSON (demo / offline / before API hydrate). */
export async function hydrateOfflineLibrary(A: Avivfit): Promise<number> {
  try {
    const res = await fetch("/exercises/library.json", { cache: "force-cache" });
    if (!res.ok) return 0;
    const data = (await res.json()) as {
      exercises?: Array<{
        id: string;
        n: string;
        en?: string;
        m: string;
        eq?: string;
        an?: string;
        w?: number;
        sets?: number;
        reps?: string;
        rest?: number;
        how?: string[];
        bw?: boolean;
        primary?: string[];
        secondary?: string[];
        credit?: string;
        oed_id?: string;
      }>;
    };
    const lib = libExArray(A);
    if (!lib || !data.exercises?.length) return 0;
    const rows: LibExRow[] = data.exercises.map((e) => ({
      id: e.id,
      n: e.n,
      en: e.en || "",
      m: e.m,
      eq: e.eq || "",
      an: e.an || e.oed_id || e.id,
      w: Number(e.w) || 0,
      sets: e.sets || 3,
      reps: e.reps || "8-12",
      rest: e.rest || 90,
      hist: [],
      how: e.how || [],
      bw: !!e.bw,
      primary: e.primary || [],
      secondary: e.secondary || [],
      credit: e.credit,
      oed_id: e.oed_id,
    }));
    upsertLibExercises(lib, rows);
    return lib.length;
  } catch {
    return 0;
  }
}

export async function hydrateExerciseLibrary(A: Avivfit) {
  // Always ensure offline catalog is present first (covers demo + API-down)
  await hydrateOfflineLibrary(A);
  try {
    const r = await api<{
      exercises: Array<{
        code: string;
        name_he: string;
        name_en?: string;
        muscle_group: string;
        equipment?: string;
        anim_key?: string;
        default_sets?: number;
        default_reps?: string;
        default_rest_sec?: number;
        default_weight?: number;
        bodyweight?: boolean;
        instructions?: string[];
        primary_muscles?: string[];
        secondary_muscles?: string[];
        credit?: string | null;
        oed_id?: string;
      }>;
    }>("/coach/exercises?limit=400");
    if (!r.exercises?.length) return;
    const lib = libExArray(A);
    if (!lib) return;
    upsertLibExercises(
      lib,
      r.exercises.map((e) => ({
        id: e.code,
        n: e.name_he,
        en: e.name_en || "",
        m: e.muscle_group,
        eq: e.equipment || "",
        an: e.anim_key || e.oed_id || e.code,
        w: Number(e.default_weight) || 0,
        sets: e.default_sets || 3,
        reps: e.default_reps || "8-12",
        rest: e.default_rest_sec || 90,
        hist: [] as number[],
        how: e.instructions || [],
        bw: !!e.bodyweight,
        primary: e.primary_muscles || [],
        secondary: e.secondary_muscles || [],
        credit: e.credit || undefined,
        oed_id: e.oed_id,
      })),
    );
  } catch {
    /* offline library already applied */
  }
}

export async function hydrateCoachClasses(A: Avivfit) {
  try {
    const r = await api<{
      classes: Array<{
        id: string;
        class_date: string;
        starts_at: string;
        class_type?: string;
        type?: string;
        coach_name?: string;
        coach?: string;
        capacity: number;
        confirmed_count: number;
        waitlist_count: number;
      }>;
    }>("/coach/classes?days=14");
    const byDate: Record<string, typeof r.classes> = {};
    const coachClassKeyToId: Record<string, string> = {};
    for (const cl of r.classes) {
      const date = String(cl.class_date).slice(0, 10);
      const time = String(cl.starts_at).slice(0, 5);
      byDate[date] = byDate[date] || [];
      byDate[date].push(cl);
      coachClassKeyToId[`${date}-${time}`] = cl.id;
    }
    A.S.apiCoachClasses = { byDate, days: Object.keys(byDate).sort() };
    window.__API_MAP__ = {
      ...(window.__API_MAP__ || { programIds: {}, menuItemIds: {} }),
      coachClassKeyToId,
    };
  } catch {
    /* demo slots remain */
  }
}

async function fetchClientWeeklySummary(A: Avivfit, period: string[] | null) {
  A.S.mysummary = true;
  A.toast("טוען סיכום שבועי…");
  try {
    if (!A.S.weeklyWeeks) {
      const weeks = await api<{ weeks?: unknown[]; default?: { start: string; end: string } }>(
        "/client/weekly-summary/weeks",
      );
      A.S.weeklyWeeks = weeks.weeks || (weeks.default ? [weeks.default] : []);
    }
    const qs =
      period && period[0] && period[1]
        ? `?periodStart=${encodeURIComponent(period[0])}&periodEnd=${encodeURIComponent(period[1])}`
        : "";
    const r = await api<Record<string, unknown>>(`/client/weekly-summary${qs}`);
    A.S.weeklySummary = r;
    A.render(true);
  } catch (err) {
    A.toast((err as Error).message || "טעינת סיכום נכשלה");
    A.render(true);
  }
}

async function postAddWater(A: Avivfit) {
  const lh = (A.S.liveHome || {}) as { waterToday?: number };
  const value = Number(lh.waterToday);
  if (!(value >= 0)) return;
  try {
    await api("/client/measurements", { method: "POST", json: { mtype: "water", value } });
  } catch (err) {
    A.toast((err as Error).message || "שמירת מים נכשלה");
  }
}

async function freezeMembershipApi(A: Avivfit) {
  const cd = A.S.cd as { id?: string } | null;
  const id = cd?.id;
  if (!id) return;
  const c = A.CL.find((x) => x.id === id);
  const freeze = !!c?.frozen;
  try {
    await api(`/coach/clients/${id}/membership/freeze`, {
      method: "POST",
      json: { freeze },
    });
  } catch (err) {
    if (c) c.frozen = !freeze;
    A.toast((err as Error).message || "הקפאת מנוי נכשלה");
    A.render(true);
  }
}

async function showBillingUi(A: Avivfit) {
  try {
    const r = await api<{
      orders?: Array<{ id: string; client_name?: string; amount_ils?: string | number; status?: string; created_at?: string }>;
      debts?: Array<{ id: string; client_name?: string; amount_ils?: string | number }>;
      metrics?: { revenue?: number; pending?: number; collectionRate?: number };
    }>("/coach/billing");
    const orders = r.orders || [];
    const debts = r.debts || [];
    A.sheet?.(
      `<h3>לוח חיובים</h3>
      <div class="tiles"><div class="tile"><b>₪${Math.round(r.metrics?.revenue || 0)}</b><span>גבייה החודש</span></div><div class="tile"><b>₪${Math.round(r.metrics?.pending || 0)}</b><span>ממתין</span></div><div class="tile"><b>${r.metrics?.collectionRate ?? "—"}%</b><span>שיעור גבייה</span></div></div>
      <h2 style="margin:8px 0 0;font-size:15px">חובות פתוחים</h2>
      ${
        debts.length
          ? debts
              .slice(0, 12)
              .map(
                (d) =>
                  `<div class="item"><div class="nm"><b>${String(d.client_name || "").replace(/</g, "&lt;")}</b></div><span class="num">₪${Math.round(Number(d.amount_ils) || 0)}</span><button class="btn sm soft" data-a="recordpay" data-v="${d.id}">רשום תשלום</button></div>`,
              )
              .join("")
          : '<div class="muted small">אין חובות פתוחים</div>'
      }
      <h2 style="margin:8px 0 0;font-size:15px">הזמנות אחרונות</h2>
      ${orders
        .slice(0, 10)
        .map(
          (o) =>
            `<div class="item"><div class="nm"><b>${String(o.client_name || "").replace(/</g, "&lt;")}</b><div class="small muted">${String(o.status || "")} · ${String(o.created_at || "").slice(0, 10)}</div></div><b class="num">₪${Math.round(Number(o.amount_ils) || 0)}</b></div>`,
        )
        .join("")}
      <button class="btn ghost" data-a="closesheet">סגירה</button>`,
    );
  } catch (err) {
    A.toast((err as Error).message || "טעינת חיובים נכשלה");
  }
}

async function showPayLinkUi(A: Avivfit) {
  const plans = A.LIB?.plans || [];
  const products = A.LIB?.products || [];
  const linkStatus = (p: { paymentLinkUrl?: string; payment_link_url?: string; payUrl?: string }) => {
    const has = !!(p.paymentLinkUrl || p.payment_link_url || p.payUrl);
    return has
      ? '<span class="pill good">קישור תשלום מוגדר</span>'
      : '<span class="pill mute">אין קישור תשלום</span>';
  };
  A.sheet?.(
    `<h3>קישורי תשלום</h3>
    <div class="small muted">עדכון קישור תשלום חיצוני למנוי או מוצר (Bit / Sumit).</div>
    <h2 style="margin:8px 0 0;font-size:15px">מנויים</h2>
    ${plans
      .map(
        (p) =>
          `<div class="item"><div class="nm"><b>${String(p.n || "").replace(/</g, "&lt;")}</b><div class="small muted">${linkStatus(p as { paymentLinkUrl?: string })}</div></div><button class="btn sm soft" data-a="setpaylink" data-v="plan:${p.id}">הגדרת קישור</button></div>`,
      )
      .join("")}
    <h2 style="margin:8px 0 0;font-size:15px">מוצרים</h2>
    ${products
      .map(
        (p) =>
          `<div class="item"><div class="nm"><b>${String(p.n || "").replace(/</g, "&lt;")}</b><div class="small muted">${linkStatus(p as { paymentLinkUrl?: string })}</div></div><button class="btn sm soft" data-a="setpaylink" data-v="prod:${p.id}">הגדרת קישור</button></div>`,
      )
      .join("")}
    <button class="btn ghost" data-a="closesheet">סגירה</button>`,
  );
}

export function enhanceSummaryApi(A: Avivfit) {
  const prev = window.__AVIVFIT_API__ || {};
  window.__AVIVFIT_API__ = {
    ...prev,
    genSummaries: async () => {
      try {
        A.toast("מייצר סיכומים…");
        const sel = A.S.bcSel || {};
        const selectedIds = Object.keys(sel).filter((id) => sel[id]);
        const body: Record<string, unknown> = {};
        if (selectedIds.length) body.clientIds = selectedIds;
        let r: {
          queue?: Array<{ name?: string; waUrl?: string | null; isPartial?: boolean; sendId?: string }>;
          message?: string;
        };
        try {
          r = await api("/coach/weekly-summaries/queue", { method: "POST", json: body });
        } catch {
          const gen = await api<{
            summaries: Array<{ id: string; client_name?: string; send_text?: string; imageUrl?: string }>;
          }>("/coach/weekly-summaries/generate", { method: "POST", json: {} });
          A.S.weeklySummaries = gen.summaries;
          A.toast(`נוצרו ${gen.summaries.length} סיכומים`);
          A.bcSheet?.();
          A.render(true);
          return;
        }
        A.S.weeklySummaries = (r.queue || []).map((q) => ({
          client_name: q.name,
          send_text: q.isPartial ? "נתונים חלקיים" : "",
          imageUrl: undefined,
          waUrl: q.waUrl,
          sendId: q.sendId,
        }));
        A.toast(r.message || `תור מוכן · ${(r.queue || []).length} לקוחות`);
        A.bcSheet?.();
        A.render(true);
      } catch (err) {
        A.toast((err as Error).message || "יצירה נכשלה");
      }
    },
    queueSummaries: async () => {
      await (window.__AVIVFIT_API__ as { genSummaries?: () => Promise<void> }).genSummaries?.();
    },
    sendSummaries: async () => {
      try {
        const queued = (A.S.weeklySummaries || []) as Array<{ waUrl?: string; sendId?: string }>;
        const sendIds = queued.map((q) => q.sendId).filter(Boolean) as string[];
        if (sendIds.length) {
          const r = await api<{ links?: Array<{ url: string; name: string }> }>(
            "/coach/weekly-summaries/queue/send",
            { method: "POST", json: { sendIds } },
          );
          const links = r.links?.length
            ? r.links
            : queued.filter((q) => q.waUrl).map((q) => ({ url: q.waUrl!, name: "" }));
          A.toast(`פותח ${links.length} קישורי WhatsApp…`);
          for (const link of links) {
            window.open(link.url, "_blank", "noopener");
            await new Promise((res) => setTimeout(res, 500));
          }
          return;
        }
        const r = await api<{ links: Array<{ url: string; name: string }> }>(
          "/coach/weekly-summaries/send-all",
          { method: "POST", json: {} },
        );
        if (!r.links?.length) {
          A.toast("אין סיכומים לשליחה — לחץ קודם על יצירת סיכומים");
          return;
        }
        A.toast(`פותח ${r.links.length} קישורי WhatsApp…`);
        for (const link of r.links) {
          window.open(link.url, "_blank", "noopener");
          await new Promise((res) => setTimeout(res, 500));
        }
      } catch (err) {
        A.toast((err as Error).message || "שליחה נכשלה");
      }
    },
    clientWeeklySummary: async (c: Record<string, unknown>) => {
      const id = String(c.id || "");
      if (!id) return;
      try {
        A.toast("מייצר סיכום שבועי…");
        const r = await api<{ summary?: { imageUrl?: string; send_text?: string; chartUrls?: Record<string, string> } }>(
          `/coach/clients/${id}/weekly-summary`,
          { method: "POST", json: {} },
        );
        A.closeSheet?.();
        const img = r.summary?.imageUrl;
        const text = r.summary?.send_text || "";
        A.sheet?.(
          `<h3>סיכום שבועי ל${String(c.n || "").replace(/</g, "&lt;")}</h3>
          ${img ? `<img src="${img}" alt="סיכום שבועי" style="width:100%;border-radius:14px">` : '<div class="muted small">נוצר סיכום בשרת</div>'}
          <div class="row" style="flex-wrap:wrap;margin-top:8px">${img ? `<a class="btn" href="${img}" target="_blank" rel="noopener" download>הורדת תמונה</a>` : ""}
          ${c.phone ? `<a class="btn soft" target="_blank" rel="noopener" href="https://wa.me/${String(c.phone).replace(/\D/g, "").replace(/^0/, "972")}?text=${encodeURIComponent(text)}">וואטסאפ</a>` : ""}</div>
          <textarea class="search" style="min-height:120px;margin-top:8px">${text.replace(/</g, "&lt;")}</textarea>
          <button class="btn ghost" data-a="closesheet">סגירה</button>`,
        );
      } catch (err) {
        A.toast((err as Error).message || "סיכום שבועי נכשל");
        A.bcSheet?.();
      }
    },
  };
}

export type { SessionUser };
