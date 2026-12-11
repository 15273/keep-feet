import { api, me, requestOtp, setToken, verifyOtp, type SessionUser } from "./api";
import { initNativeShell } from "./native";
import {
  enhanceSummaryApi,
  hydrateCoachClasses,
  hydrateExerciseLibrary,
  hydrateFoods,
  hydrateOfflineLibrary,
  wireExtendedActions,
  wireOptimisticBooking,
  type Avivfit,
} from "./wire-actions";
import {
  loadMediaCatalogs,
  resolveExerciseMedia,
  setExerciseMediaOverride,
  clearExerciseMediaOverride,
  mediaCoverage,
  muscleMapHtml,
  musclesForExercise,
  exerciseAnimHtml,
  exerciseCreditHtml,
  exerciseDetailVisualHtml,
  exerciseCardThumbHtml,
} from "./media";
import exerciseMuscles from "./media/exercise-muscles.json";

void initNativeShell();

declare global {
  interface Window {
    __AVIVFIT__?: Avivfit;
    __EXERCISE_MEDIA__?: {
      ready: boolean;
      animHtml: typeof exerciseAnimHtml;
      creditHtml: typeof exerciseCreditHtml;
      detailVisualHtml: typeof exerciseDetailVisualHtml;
      cardThumbHtml: typeof exerciseCardThumbHtml;
      muscleMapHtml: typeof muscleMapHtml;
      musclesForExercise: typeof musclesForExercise;
      resolve: typeof resolveExerciseMedia;
      setOverride: typeof setExerciseMediaOverride;
      clearOverride: typeof clearExerciseMediaOverride;
      coverage: typeof mediaCoverage;
      byCode: Record<string, { primary: string[]; secondary: string[]; anim: string }>;
    };
    __API_MAP__?: {
      programIds: Record<string, string>;
      menuItemIds: Record<string, string>;
      classKeyToId?: Record<string, string>;
      classKeyToBookingId?: Record<string, string>;
      planServerIds?: Record<string, string>;
      productServerIds?: Record<string, string>;
      workoutLogId?: string;
      setIds?: Record<string, string>;
      logExerciseIds?: Record<string, string>;
      exerciseCodeByLogEx?: Record<string, string>;
      coachClassKeyToId?: Record<string, string>;
      user?: SessionUser;
    };
    __AVIVFIT_API__?: {
      book?: (key: string) => void;
      cancel?: (key: string) => void;
      wait?: (key: string) => void;
      unwait?: (key: string) => void;
      confirmBuy?: (id: string) => void;
      sendSummaries?: () => void;
      genSummaries?: () => void;
      queueSummaries?: () => void;
      clientWeeklySummary?: (c: Record<string, unknown>) => void;
    };
  }
}

const authRoot = document.getElementById("auth-root")!;
const stage = document.getElementById("app-stage")!;

function installExerciseMediaBridge(): void {
  window.__EXERCISE_MEDIA__ = {
    ready: false,
    animHtml: exerciseAnimHtml,
    creditHtml: exerciseCreditHtml,
    detailVisualHtml: exerciseDetailVisualHtml,
    cardThumbHtml: exerciseCardThumbHtml,
    muscleMapHtml,
    musclesForExercise,
    resolve: resolveExerciseMedia,
    setOverride: setExerciseMediaOverride,
    clearOverride: clearExerciseMediaOverride,
    coverage: mediaCoverage,
    byCode: exerciseMuscles as Record<string, { primary: string[]; secondary: string[]; anim: string }>,
  };
}

async function loadPrototype(): Promise<Avivfit> {
  installExerciseMediaBridge();
  try {
    await loadMediaCatalogs();
    if (window.__EXERCISE_MEDIA__) window.__EXERCISE_MEDIA__.ready = true;
  } catch (e) {
    console.warn("Exercise media catalogs unavailable; using CC0 SVG fallback", e);
  }
  const prototypeUrl = (await import("./prototype.js?url")).default;
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = prototypeUrl;
    s.onload = () => {
      if (!window.__AVIVFIT__) reject(new Error("prototype failed"));
      else {
        // Merge muscle maps into demo LIB.ex for offline / pre-hydrate UI
        const lib = (window.__AVIVFIT__ as unknown as { LIB: { ex: Array<Record<string, unknown>> } }).LIB;
        for (const x of lib.ex) {
          const m = (exerciseMuscles as Record<string, { primary: string[]; secondary: string[] }>)[
            String(x.id)
          ];
          if (m) {
            x.primary = m.primary;
            x.secondary = m.secondary;
          }
        }
        resolve(window.__AVIVFIT__);
      }
    };
    s.onerror = () => reject(new Error("failed to load prototype"));
    document.body.appendChild(s);
  });
}

function authView(step: "email" | "code", email = "", err = "", hint = "") {
  authRoot.innerHTML = `
  <div class="auth-wrap">
    <form class="auth-card" id="auth-form" novalidate>
      <div class="logo" style="width:56px;height:56px;border-radius:50%;background:#fff;display:grid;place-items:center;overflow:hidden">
        <strong style="color:#121417;font-size:13px">AVIV</strong>
      </div>
      <h1>AVIVFIT</h1>
      <p>${step === "email" ? "התחברות עם קוד חד־פעמי למייל. אין הרשמה פתוחה — רק בהזמנת מאמן." : `שלחנו קוד אל ${email}`}</p>
      ${
        step === "email"
          ? `<div class="field"><label for="email">אימייל</label><input id="email" name="email" type="email" required value="${email}" placeholder="name@domain.com" autocomplete="username" dir="ltr"></div>`
          : `<div class="field"><label for="code">קוד בן 6 ספרות</label><input id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" dir="ltr" placeholder="000000"></div>
             <input type="hidden" name="email" value="${email}">`
      }
      <div class="auth-error" role="alert">${err}</div>
      <button class="btn" type="submit">${step === "email" ? "שלחו לי קוד" : "התחברות"}</button>
      ${step === "code" ? `<button class="btn ghost" type="button" id="back">חזרה</button>` : ""}
      <div class="auth-hint">${hint || "דמו: client@avivfit.local · coach@avivfit.local · admin@avivfit.local"}</div>
    </form>
  </div>`;

  const form = document.getElementById("auth-form") as HTMLFormElement;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      if (step === "email") {
        const em = String(fd.get("email") || "").trim();
        if (!em) {
          authView("email", "", "אימייל חובה");
          return;
        }
        if (!/^\S+@\S+\.\S+$/.test(em)) {
          authView("email", em, "כתובת אימייל לא תקינה");
          return;
        }
        const r = await requestOtp(em);
        authView("code", em, "", r.devCode ? `קוד לפיתוח: ${r.devCode}` : "");
      } else {
        const em = String(fd.get("email") || "").trim();
        const code = String(fd.get("code") || "").trim();
        if (!/^\d{6}$/.test(code)) {
          authView("code", em, "קוד בן 6 ספרות");
          return;
        }
        const r = await verifyOtp(em, code);
        setToken(r.token);
        await bootApp(r.user);
      }
    } catch (err) {
      authView(step, email || String(fd.get("email") || ""), (err as Error).message || "שגיאה");
    }
  });
  document.getElementById("back")?.addEventListener("click", () => authView("email", email));
}

async function hydrateClient(A: Avivfit, user: SessionUser) {
  const home = await api<{
    client: {
      name: string;
      healthDone: boolean;
      targets: { kcal: number; protein: number; carbs: number; fat: number };
      membership: {
        plan: string;
        kind: string;
        until: string;
        entries: number | null;
        status: string;
        expired?: boolean;
        limit: number;
        perDay: number;
      } | null;
      coach?: { name: string; phone?: string | null; whatsappUrl?: string | null } | null;
    };
    programs: Array<{ id: string; name: string; day_label: string; status: string; sort_order: number }>;
    todayNutrition: { k: number; p: number; c: number; f: number };
    stepsYesterday: number;
    stepsToday?: number;
    stepsTarget?: number;
    waterToday?: number;
    waterTarget?: number;
    loggingStreak?: number;
    workoutsThisWeek?: number;
    workoutsPlan?: number;
    nextWorkout?: { id: string; name: string; dayLabel?: string; status: string; exCount?: number } | null;
    nextClass?: {
      id: string;
      date: string;
      startsAt: string;
      type: string;
      coach: string;
    } | null;
  }>("/client/home");

  const program = await api<{
    programs: Array<{
      id: string;
      name: string;
      day_label: string;
      status: string;
      exercises: Array<{
        id: string;
        exercise_id: string;
        code: string;
        name_he: string;
        name_en?: string;
        sets: number;
        reps: string;
        rest_sec: number;
        prescribed_weight: number;
        instructions: string[];
        anim_key: string;
        muscle_group: string;
        equipment: string;
        primary_muscles?: string[];
        secondary_muscles?: string[];
        credit?: string;
        alternatives: Array<{ id: string; code: string; name_he: string }>;
        weightHistory: number[];
      }>;
    }>;
  }>("/client/program");

  const nutrition = await api<{
    meals: Array<{
      id: string;
      name: string;
      meal_time: string;
      items: Array<{
        id: string;
        name: string;
        qty_g: number;
        kcal: number;
        protein: number;
        carbs: number;
        fat: number;
        alternatives: Array<{
          id: string;
          name: string;
          qty_g: number;
          kcal: number;
          protein: number;
          carbs: number;
          fat: number;
        }>;
      }>;
    }>;
    eaten: Array<{
      id?: string;
      menu_item_id: string | null;
      name: string;
      kcal?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      qty_g?: number;
      eaten?: boolean;
    }>;
  }>("/client/nutrition/today");

  const progress = await api<{
    heightCm?: number | null;
    weight: Array<{
      logged_on: string;
      value: string | number;
      bodyFatPct?: number | null;
    }>;
    girths: Array<{ logged_on: string; area: string; value: string }>;
    steps: Array<{ logged_on: string; value: string }>;
    water?: Array<{ logged_on: string; value: string }>;
    photos?: Array<{ id: string; taken_on: string; angle: string; url: string | null }>;
    bmi?: number | null;
    deltas?: Record<string, number | null>;
  }>("/client/progress");

  A.S.role = user.role === "admin" ? "coach" : user.role;
  if (user.role === "client") A.S.role = "client";

  // membership
  if (home.client.membership) {
    const m = home.client.membership as {
      plan: string;
      kind: string;
      until: string;
      entries: number | null;
      status: string;
      expired?: boolean;
      limit: number;
      perDay: number;
      perMonth?: number;
      perTotal?: number;
    };
    A.S.member = {
      planId: "p1",
      plan: m.plan,
      kind: m.kind,
      limit: m.limit,
      perDay: m.perDay,
      perMonth: m.perMonth || 0,
      until: (() => {
        const ymd = String(m.until || "").slice(0, 10);
        return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd.split("-").reverse().join("/") : "—";
      })(),
      entries: m.entries,
      expired: !!m.expired || m.status === "expired",
    };
    if (A.CL[0]) {
      A.CL[0].until = A.S.member.until;
      A.CL[0].frozen = !!m.expired;
    }
  }
  if (A.S.health) A.S.health.done = home.client.healthDone;

  // Home KPI fields (C2) — applied by homeView via S.liveHome
  const nextProg =
    home.nextWorkout ||
    (home.programs || []).find((p) => p.status !== "done") ||
    null;
  A.S.liveHome = {
    stepsYesterday: home.stepsYesterday,
    stepsTarget: home.stepsTarget ?? 10000,
    waterToday: home.waterToday ?? 0,
    waterTarget: home.waterTarget ?? 2.5,
    loggingStreak: home.loggingStreak ?? 0,
    todayNutrition: home.todayNutrition,
    targets: home.client.targets,
    client: { coach: home.client.coach || null },
    coach: home.client.coach || null,
    workoutsThisWeek:
      home.workoutsThisWeek ?? (home.programs || []).filter((p) => p.status === "done").length,
    workoutsPlan: home.workoutsPlan ?? (home.programs || []).length,
    nextWorkout: nextProg
      ? {
          name: nextProg.name,
          day:
            (nextProg as { dayLabel?: string; day_label?: string }).dayLabel ||
            (nextProg as { day_label?: string }).day_label ||
            "",
          status: nextProg.status,
          exCount: Number((nextProg as { exCount?: number }).exCount) || 0,
          estMin: 45,
        }
      : null,
  };
  if (home.stepsTarget != null && A.PROG.steps) {
    (A.PROG.steps as { goal?: number }).goal = home.stepsTarget;
  }
  if (home.waterTarget != null && A.PROG.water) {
    (A.PROG.water as { goal?: number }).goal = home.waterTarget;
  }
  if (home.waterToday != null && A.PROG.water) {
    A.PROG.water.vals = [...(A.PROG.water.vals || []).slice(0, -1), Number(home.waterToday)];
  }
  if (home.nextClass?.date && /^\d{4}-\d{2}-\d{2}$/.test(home.nextClass.date)) {
    A.S.liveHome.nextClass = [home.nextClass.date, String(home.nextClass.startsAt).slice(0, 5)];
    A.S.liveHome.nextClassMeta = `${home.nextClass.type} · ${home.nextClass.coach}`;
  }
  if (home.client.targets) {
    A.setTargets?.({
      k: Number(home.client.targets.kcal) || 0,
      p: Number(home.client.targets.protein) || 0,
      c: Number(home.client.targets.carbs) || 0,
      f: Number(home.client.targets.fat) || 0,
    });
  }
  if (home.stepsYesterday != null) {
    A.PROG.steps.vals = [...(A.PROG.steps.vals || []).slice(0, -1), Number(home.stepsYesterday)];
  }

  try {
    const card = await api<{
      membership: {
        typeLabel?: string;
        planName?: string;
        status?: string;
        badge?: string;
        bigNumber?: number | string;
        bigLabel?: string;
        progress?: number | null;
        endsAt?: string | null;
        daysLeft?: number | null;
        expired?: boolean;
        active?: boolean;
      } | null;
    }>("/client/membership-card");
    A.S.membershipCard = card.membership;
  } catch {
    A.S.membershipCard = null;
  }

  // schedule + shop from API
  try {
    const schedule = await api<{
      classes: Array<{
        id: string;
        date: string;
        time: string;
        type: string;
        coach: string;
        capacity: number;
        confirmed: number;
        free: number;
        myStatus: string | null;
        myBookingId: string | null;
      }>;
      membership: typeof home.client.membership;
    }>("/client/schedule?days=7");
    const byDate: Record<string, typeof schedule.classes> = {};
    const classKeyToId: Record<string, string> = {};
    const classKeyToBookingId: Record<string, string> = {};
    const booked = new Set<string>();
    const waitlist = new Set<string>();
    for (const cl of schedule.classes) {
      byDate[cl.date] = byDate[cl.date] || [];
      byDate[cl.date].push(cl);
      const key = `${cl.date}-${cl.time}`;
      classKeyToId[key] = cl.id;
      if (cl.myBookingId) classKeyToBookingId[key] = cl.myBookingId;
      if (cl.myStatus === "confirmed" || cl.myStatus === "attended") booked.add(key);
      if (cl.myStatus === "waitlist") waitlist.add(key);
    }
    const days = Object.keys(byDate).sort();
    A.S.apiSchedule = { days, byDate };
    A.S.booked = booked;
    A.S.waitlist = waitlist;
    if (days.length) A.S.day = days[0];
    const nextBooked = [...booked]
      .map((k) => {
        const i = k.lastIndexOf("-");
        return [k.slice(0, i), k.slice(i + 1)] as [string, string];
      })
      .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))[0];
    if (nextBooked) {
      const cl = (byDate[nextBooked[0]] || []).find((c) => c.time === nextBooked[1]);
      A.S.liveHome = {
        ...(A.S.liveHome || {}),
        nextClass: nextBooked,
        nextClassMeta: cl ? `${cl.type} · ${cl.coach}` : undefined,
      };
    }
    window.__API_MAP__ = {
      ...(window.__API_MAP__ || { programIds: {}, menuItemIds: {} }),
      classKeyToId,
      classKeyToBookingId,
      user,
    };

    const catalog = await api<{
      plans: Array<{
        id: string;
        code: string;
        name: string;
        price_ils: string;
        kind: string;
        months: number;
        entries: number;
        limit_per_day: number;
        limit_per_week: number;
        limit_per_month: number;
        imageUrl: string | null;
      }>;
      products: Array<{
        id: string;
        code: string;
        name: string;
        description: string;
        price_ils: string;
        stock: number;
        imageUrl: string | null;
      }>;
    }>("/shop/catalog");
    const lib = (A as unknown as { LIB: { plans: Array<Record<string, unknown>>; products: Array<Record<string, unknown>> } }).LIB;
    const planServerIds: Record<string, string> = {};
    const productServerIds: Record<string, string> = {};
    lib.plans = catalog.plans.map((p, i) => {
      const localId = p.code || `plan${i}`;
      planServerIds[localId] = p.id;
      planServerIds[p.id] = p.id;
      return {
        id: localId,
        n: p.name,
        kind: p.kind === "punch" ? "card" : "period",
        price: Number(p.price_ils),
        months: p.months,
        entries: p.entries,
        perWeek: p.limit_per_week,
        perDay: p.limit_per_day,
        perMonth: p.limit_per_month,
        active: true,
        img: p.imageUrl || undefined,
        _serverId: p.id,
      };
    });
    lib.products = catalog.products.map((p, i) => {
      const localId = p.code || `prod${i}`;
      productServerIds[localId] = p.id;
      productServerIds[p.id] = p.id;
      return {
        id: localId,
        n: p.name,
        price: Number(p.price_ils),
        stock: p.stock,
        desc: p.description,
        active: true,
        img: p.imageUrl || undefined,
        _serverId: p.id,
      };
    });
    const orders = await api<{
      orders: Array<{ amount_ils: string; created_at: string; items: Array<{ name: string }> }>;
    }>("/client/orders");
    A.S.invoices = orders.orders.map((o) => ({
      d: String(o.created_at).slice(0, 10).split("-").reverse().join("/"),
      t: o.items.map((i) => i.name).join(", ") || "הזמנה",
      p: Number(o.amount_ils),
    }));
    window.__API_MAP__ = {
      ...(window.__API_MAP__ || { programIds: {}, menuItemIds: {} }),
      planServerIds,
      productServerIds,
      classKeyToId,
      classKeyToBookingId,
      user,
    };
  } catch (e) {
    console.warn("schedule/shop hydrate failed", e);
  }

  // program → prototype shape
  const programIds: Record<string, string> = {};
  A.S.program = program.programs.map((p, i) => {
    const localId = "w" + (i + 1);
    programIds[localId] = p.id;
    return {
      id: localId,
      tplId: p.id,
      name: p.name,
      day: p.day_label || "",
      status: p.status === "done" ? "done" : p.status === "active" ? "active" : "todo",
      startAt: 0,
      result: null,
      _serverId: p.id,
      exs: p.exercises.map((e) => ({
        exId: e.code,
        reps: e.reps,
        rest: e.rest_sec,
        _serverExerciseId: e.exercise_id,
        _programExerciseId: e.id,
        alternatives: e.alternatives,
        rows: Array.from({ length: e.sets }, () => ({
          w: Number(e.prescribed_weight) || 0,
          r: parseInt(e.reps, 10) || 10,
          done: false,
        })),
      })),
    };
  });

  // Patch home next-workout exercise count from hydrated program
  if (A.S.liveHome?.nextWorkout && Array.isArray(A.S.program) && A.S.program.length) {
    const nw = A.S.liveHome.nextWorkout as { name?: string; exCount?: number };
    const programs = A.S.program as Array<{ name?: string; status?: string; exs?: unknown[] }>;
    const match = programs.find((w) => w.name === nw.name) || programs.find((w) => w.status !== "done");
    if (match?.exs?.length) {
      (A.S.liveHome.nextWorkout as { exCount: number }).exCount = match.exs.length;
    }
  }

  // ensure LIB.ex has codes from server (+ muscle map fields)
  for (const p of program.programs) {
    for (const e of p.exercises) {
      const lib = (window.__AVIVFIT__ as unknown as { LIB: { ex: Array<Record<string, unknown>> } }).LIB;
      const localMuscles = (exerciseMuscles as Record<string, { primary: string[]; secondary: string[] }>)[
        e.code
      ];
      const primary = e.primary_muscles?.length ? e.primary_muscles : localMuscles?.primary || [];
      const secondary = e.secondary_muscles?.length
        ? e.secondary_muscles
        : localMuscles?.secondary || [];
      if (!lib.ex.find((x) => x.id === e.code)) {
        lib.ex.push({
          id: e.code,
          n: e.name_he,
          en: e.name_en || "",
          m: e.muscle_group,
          eq: e.equipment,
          an: e.anim_key,
          w: e.prescribed_weight,
          sets: e.sets,
          reps: e.reps,
          rest: e.rest_sec,
          hist: e.weightHistory || [],
          how: e.instructions || [],
          primary,
          secondary,
        });
      } else {
        const x = lib.ex.find((x) => x.id === e.code)!;
        x.hist = e.weightHistory || x.hist;
        x.w = e.prescribed_weight;
        x.primary = primary;
        x.secondary = secondary;
        if (e.name_en) x.en = e.name_en;
        if (e.instructions?.length) x.how = e.instructions;
      }
    }
  }

  // meals
  A.MEALS.splice(0, A.MEALS.length);
  const menuItemIds: Record<string, string> = {};
  const eatenSet = new Set(nutrition.eaten.filter((e) => e.menu_item_id).map((e) => e.menu_item_id));
  for (const meal of nutrition.meals) {
    const items = meal.items.map((it) => {
      menuItemIds[it.id] = it.id;
      return {
        n: it.name,
        k: Number(it.kcal),
        p: Number(it.protein),
        c: Number(it.carbs),
        f: Number(it.fat),
        eaten: eatenSet.has(it.id),
        _id: it.id,
        alts: (it.alternatives || []).map((a) => ({
          n: a.name,
          k: Number(a.kcal),
          p: Number(a.protein),
          c: Number(a.carbs),
          f: Number(a.fat),
          _id: a.id,
        })),
      };
    });
    A.MEALS.push({
      n: meal.name,
      t: String(meal.meal_time || "").slice(0, 5),
      items,
    });
  }
  A.refreshTargets?.();
  const apiTargets = (nutrition as { targets?: { kcal?: number; protein?: number; carbs?: number; fat?: number } | null })
    .targets;
  if (apiTargets && Number(apiTargets.kcal) > 0) {
    A.setTargets?.({
      k: Number(apiTargets.kcal),
      p: Number(apiTargets.protein) || 0,
      c: Number(apiTargets.carbs) || 0,
      f: Number(apiTargets.fat) || 0,
    });
  }

  // progress
  if (progress.heightCm != null) A.S.heightCm = Number(progress.heightCm);
  if (progress.weight.length) {
    A.PROG.weight.vals = progress.weight.map((w) => Number(w.value));
    // Full YYYY-MM-DD so chart can time-scale + format dd/MM
    A.PROG.weight.labs = progress.weight.map((w) => String(w.logged_on).slice(0, 10));
    A.S.bfVals = progress.weight
      .filter((w) => w.bodyFatPct != null && Number(w.bodyFatPct) > 0)
      .map((w) => Number(w.bodyFatPct));
    A.S.bfLabs = progress.weight
      .filter((w) => w.bodyFatPct != null && Number(w.bodyFatPct) > 0)
      .map((w) => String(w.logged_on).slice(0, 10));
  }
  if (progress.steps.length) {
    A.PROG.steps.vals = progress.steps.map((s) => Number(s.value));
    A.PROG.steps.labs = progress.steps.map((s) => String(s.logged_on).slice(0, 10));
  }
  if (progress.water?.length) {
    A.PROG.water = A.PROG.water || { label: "מים", unit: "ליטר", vals: [], labs: [], goal: 2.5 };
    A.PROG.water.vals = progress.water.map((w) => Number(w.value));
    A.PROG.water.labs = progress.water.map((w) => String(w.logged_on).slice(0, 10));
  }
  const girthMap: Record<string, number[]> = {};
  const girthLabs: Record<string, string[]> = {};
  for (const g of progress.girths) {
    if (!g.area) continue;
    girthMap[g.area] = girthMap[g.area] || [];
    girthLabs[g.area] = girthLabs[g.area] || [];
    girthMap[g.area].push(Number(g.value));
    girthLabs[g.area].push(String(g.logged_on).slice(0, 10));
  }
  if (Object.keys(girthMap).length) {
    A.PROG.girth.measures = { ...A.PROG.girth.measures, ...girthMap };
    (A.PROG.girth as { labsByArea?: Record<string, string[]> }).labsByArea = girthLabs;
    A.PROG.girth.cur = Object.keys(girthMap)[0];
    A.PROG.girth.labs = girthLabs[A.PROG.girth.cur] || [];
  }

  // free-log extras (no menu item)
  const freeLogs = nutrition.eaten.filter((e) => !e.menu_item_id && e.eaten !== false);
  if (freeLogs.length) {
    A.EXTRA.splice(0, A.EXTRA.length);
    for (const e of freeLogs) {
      A.EXTRA.push({
        n: e.name,
        k: Number(e.kcal),
        p: Number(e.protein),
        c: Number(e.carbs),
        f: Number(e.fat),
        qtyG: Number(e.qty_g) || 100,
        eaten: true,
        _logId: e.id,
      });
    }
  }

  // nutrition report (default week for charts; day shown in UI period)
  try {
    const period = String(A.S.nutPeriod || "week");
    const rep = await api<{ report: Record<string, unknown> }>(
      `/client/nutrition/report?period=${encodeURIComponent(period)}`,
    );
    A.S.nutReport = rep.report;
  } catch {
    /* offline / demo */
  }

  // update live client display name in CL[0] + photos
  if (A.CL[0]) {
    A.CL[0].n = home.client.name;
    A.CL[0].live = true;
    if (progress.photos?.length) {
      A.CL[0].photos = progress.photos
        .filter((p) => p.url)
        .map((p) => ({
          d: String(p.taken_on).slice(0, 10).split("-").reverse().slice(0, 2).join("/"),
          u: p.url as string,
          _serverId: p.id,
          angle: p.angle,
        }));
    }
  }

  await hydrateFoods(A);

  window.__API_MAP__ = {
    ...(window.__API_MAP__ || {}),
    programIds,
    menuItemIds,
    user,
  };
}

async function hydrateCoach(A: Avivfit, user: SessionUser) {
  A.S.role = "coach";
  // Coach tabs are clients/notifs/train/cls/biz — never leave client "home" selected
  if (!["clients", "notifs", "train", "cls", "biz"].includes(String(A.S.tab))) {
    A.S.tab = "clients";
  }
  const clients = await api<{
    clients: Array<{
      id: string;
      name: string;
      email: string;
      phone: string;
      plan_name: string;
      membership_status: string;
      ends_at: string;
      workouts_week: number;
      avg_kcal: number;
      target_kcal: number;
      adherence: number | null;
      overTarget: boolean;
      noNutritionLog?: boolean;
      farOffTarget?: boolean;
      daysLogged?: number;
      expired: boolean;
      frozen: boolean;
      tags?: string[];
    }>;
  }>("/coach/clients");

  const notifs = await api<{
    notifications: Array<{
      id: string;
      ntype: string;
      body: string;
      client_name: string;
      client_id: string;
      read_at: string | null;
      created_at: string;
    }>;
  }>("/coach/notifications");

  try {
    const flags = await api<{
      flags: Array<{
        clientId: string;
        name: string;
        flag: string;
        daysLogged: number;
        avgKcal: number;
        targetKcal: number;
        adherencePct: number | null;
      }>;
    }>("/coach/nutrition/flags");
    A.S.nutritionFlags = flags.flags || [];
  } catch {
    A.S.nutritionFlags = [];
  }

  A.CL.splice(0, A.CL.length);
  for (const c of clients.clients) {
    A.CL.push({
      id: c.id,
      n: c.name,
      phone: c.phone,
      planId: "p1",
      until: c.ends_at ? String(c.ends_at).slice(0, 10).split("-").reverse().join("/") : "",
      frozen: c.frozen,
      tags: Array.isArray((c as { tags?: string[] }).tags) ? (c as { tags?: string[] }).tags : [],
      target: { k: c.target_kcal, p: 0, c: 0, f: 0 },
      kcal: Array(7).fill(c.avg_kcal || c.target_kcal),
      steps: Array(7).fill(6000),
      noNutritionLog: Boolean((c as { noNutritionLog?: boolean }).noNutritionLog),
      farOffTarget: Boolean((c as { farOffTarget?: boolean }).farOffTarget),
      work: { done: c.workouts_week, plan: 4 },
      wt: [70],
      wl: ["היום"],
      girth: { חזה: [100], מותן: [85], טבור: [80], אגן: [95], "בטן תחתונה": [88], צוואר: [38] },
      notes: "",
      inv: [],
      mult: 1,
      _server: true,
    });
  }

  A.S.notifs = notifs.notifications.map((n, i) => ({
    id: n.id || "n" + i,
    ty: n.ntype,
    txt: n.body,
    who: n.client_name || "",
    cid: n.client_id,
    t: new Date(n.created_at).toLocaleString("he-IL"),
    read: !!n.read_at,
  }));

  await hydrateCoachClasses(A);
  await hydrateExerciseLibrary(A);
  try {
    const dash = await api<{ tiles?: Array<{ id: string; label: string; value: number; filter?: string }> }>(
      "/coach/dashboard",
    );
    A.S.dashTiles = dash.tiles || null;
  } catch {
    A.S.dashTiles = null;
  }
  if (user.role === "admin") {
    (A.S as { isAdmin?: boolean }).isAdmin = true;
  }
  window.__API_MAP__ = { ...(window.__API_MAP__ || { programIds: {}, menuItemIds: {} }), user };
}

function wireApiActions(A: Avivfit) {
  const refreshSchedule = async () => {
    const schedule = await api<{
      classes: Array<{
        id: string;
        date: string;
        time: string;
        capacity: number;
        confirmed: number;
        free: number;
        myStatus: string | null;
        myBookingId: string | null;
        type: string;
        coach: string;
      }>;
    }>("/client/schedule?days=7");
    const byDate: Record<string, typeof schedule.classes> = {};
    const classKeyToId: Record<string, string> = {};
    const classKeyToBookingId: Record<string, string> = {};
    const booked = new Set<string>();
    const waitlist = new Set<string>();
    for (const cl of schedule.classes) {
      byDate[cl.date] = byDate[cl.date] || [];
      byDate[cl.date].push(cl);
      const key = `${cl.date}-${cl.time}`;
      classKeyToId[key] = cl.id;
      if (cl.myBookingId) classKeyToBookingId[key] = cl.myBookingId;
      if (cl.myStatus === "confirmed" || cl.myStatus === "attended") booked.add(key);
      if (cl.myStatus === "waitlist") waitlist.add(key);
    }
    A.S.apiSchedule = { days: Object.keys(byDate).sort(), byDate };
    A.S.booked = booked;
    A.S.waitlist = waitlist;
    if (window.__API_MAP__) {
      window.__API_MAP__.classKeyToId = classKeyToId;
      window.__API_MAP__.classKeyToBookingId = classKeyToBookingId;
    }
  };

  wireOptimisticBooking(A, refreshSchedule);
  enhanceSummaryApi(A);
  wireExtendedActions(A);

  window.__AVIVFIT_API__ = {
    ...(window.__AVIVFIT_API__ || {}),
    confirmBuy: async (localId) => {
      const map = window.__API_MAP__;
      const planId = map?.planServerIds?.[localId];
      const productId = map?.productServerIds?.[localId];
      try {
        await api("/client/orders", {
          method: "POST",
          json: planId ? { planId } : { productId },
        });
        A.closeSheet?.();
        A.toast("ההזמנה נרשמה והועברה למאמן (ללא חיוב)");
        const home = await api<{
          client: { membership: { plan: string; kind: string; until: string; entries: number | null; expired?: boolean; status: string; limit: number; perDay: number; perMonth?: number } | null };
        }>("/client/home");
        if (home.client.membership) {
          const m = home.client.membership;
          A.S.member = {
            ...A.S.member,
            plan: m.plan,
            kind: m.kind,
            until: (() => {
              const ymd = String(m.until || "").slice(0, 10);
              return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd.split("-").reverse().join("/") : "—";
            })(),
            entries: m.entries,
            expired: !!m.expired || m.status === "expired",
            limit: m.limit,
            perDay: m.perDay,
            perMonth: m.perMonth || 0,
          };
        }
        A.render(true);
      } catch (err) {
        A.toast((err as Error).message || "הזמנה נכשלה");
      }
    },
  };

  // Remaining capture hooks for measurements / workout lifecycle / coach notifs
  document.addEventListener(
    "click",
    async (e) => {
      const map = window.__API_MAP__;
      if (!map?.user) return;
      const b = (e.target as HTMLElement).closest?.("[data-a]") as HTMLElement | null;
      if (!b) return;
      const a = b.dataset.a;
      const v = b.dataset.v;

      try {
        if (map.user.role === "client") {
          if (a === "wgsave" || a === "addval") {
            const prev = [...A.PROG.weight.vals];
            const prevBf = [...((A.S.bfVals as number[]) || [])];
            setTimeout(async () => {
              if (a === "addval" && A.S.sub && (A.S.sub as { prog?: string }).prog !== "weight") {
                const sub = (A.S.sub as { prog?: string }).prog;
                if (sub === "girth") {
                  const cur = A.PROG.girth.cur;
                  const last = A.PROG.girth.measures[cur]?.at(-1);
                  if (last != null) {
                    try {
                      await api("/client/measurements", {
                        method: "POST",
                        json: { mtype: "girth", area: cur, value: last },
                      });
                    } catch (err) {
                      A.toast((err as Error).message || "שמירת היקף נכשלה");
                    }
                  }
                  return;
                }
                if (sub === "steps" || sub === "water") {
                  const vals =
                    sub === "steps" ? A.PROG.steps.vals : A.PROG.water?.vals;
                  const last = vals?.at(-1);
                  if (last != null) {
                    try {
                      await api("/client/measurements", {
                        method: "POST",
                        json: { mtype: sub, value: last },
                      });
                    } catch (err) {
                      A.toast((err as Error).message || "שמירה נכשלה");
                    }
                  }
                  return;
                }
              }
              const last = A.PROG.weight.vals.at(-1);
              const bf = (A.S.bfVals as number[] | undefined)?.at(-1);
              if (last) {
                try {
                  await api("/client/measurements", {
                    method: "POST",
                    json: {
                      mtype: "weight",
                      value: last,
                      ...(bf != null && bf > 0 ? { bodyFatPct: bf } : {}),
                    },
                  });
                } catch (err) {
                  A.PROG.weight.vals = prev;
                  A.S.bfVals = prevBf;
                  A.render(true);
                  A.toast((err as Error).message || "שמירת משקל נכשלה");
                }
              }
            }, 50);
          }
          if (a === "mssave") {
            setTimeout(async () => {
              const cur = A.PROG.girth.cur;
              const vals = A.PROG.girth.measures[cur];
              const last = vals?.at(-1);
              if (last != null) {
                try {
                  await api("/client/measurements", {
                    method: "POST",
                    json: { mtype: "girth", area: cur, value: last },
                  });
                } catch (err) {
                  A.toast((err as Error).message || "שמירת היקף נכשלה");
                }
              }
            }, 50);
          }
          if (a === "finish" || a === "doneok") {
            if (map.workoutLogId) {
              await api(`/client/workouts/${map.workoutLogId}/finish`, { method: "POST" });
              map.workoutLogId = undefined;
              map.setIds = undefined;
              map.logExerciseIds = undefined;
            }
          }
        }

        if (map.user.role === "coach" || map.user.role === "admin") {
          if (a === "nread" && v) {
            await api(`/coach/notifications/${v}/read`, { method: "POST" }).catch(() => undefined);
          }
          if (a === "nreadall" || a === "readall") {
            await api("/coach/notifications/read-all", { method: "POST" }).catch(() => undefined);
          }
          if (a === "delclient" && v) {
            if (map.user.role !== "admin") {
              A.toast("רק אדמין יכול למחוק לקוח לצמיתות");
              return;
            }
            const ok = window.confirm(
              "למחוק את הלקוח ואת כל הנתונים שלו? פעולה זו לסימון מחיקה במערכת (M28) ואינה ניתנת לביטול בקלות.",
            );
            if (!ok) return;
            try {
              await api(`/admin/clients/${v}`, { method: "DELETE" });
              A.toast("הלקוח סומן כמחוק");
              A.CL = A.CL.filter((c) => c.id !== v);
              A.S.cd = null;
              A.render(true);
            } catch (err) {
              A.toast((err as Error).message || "מחיקת לקוח נכשלה");
            }
          }
          if (a === "invsend" && v) {
            const inv = await api<{ invite?: { link: string; code: string; whatsappUrl?: string } }>(
              `/coach/clients/${v}/invite`,
            ).catch(() => null);
            if (inv?.invite?.whatsappUrl) {
              window.open(inv.invite.whatsappUrl, "_blank", "noopener");
            } else if (inv?.invite?.link) {
              await navigator.clipboard?.writeText(inv.invite.link).catch(() => undefined);
              A.toast(`קישור הזמנה: ${inv.invite.code}`);
            }
          }
        }
      } catch (err) {
        console.warn("api action failed", a, err);
        A.toast("שמירה לשרת נכשלה");
      }
    },
    true,
  );
}

async function bootApp(user: SessionUser, opts: { skipHydrate?: boolean } = {}) {
  authRoot.innerHTML = "";
  stage.hidden = false;
  const A = await loadPrototype();
  window.__API_MAP__ = { programIds: {}, menuItemIds: {}, user };
  A.S.hideRoleSwitch = true;
  const rb = document.querySelector(".rolebox") as HTMLElement | null;
  if (rb) rb.style.display = "none";

  A.showSkeleton?.(true);
  let hydrateOk = false;
  try {
    if (opts.skipHydrate) {
      hydrateOk = true;
      A.showBanner?.("", false);
    } else if (user.role === "client") {
      await hydrateClient(A, user);
      hydrateOk = true;
      A.showBanner?.("", false);
    } else {
      await hydrateCoach(A, user);
      hydrateOk = true;
      A.showBanner?.("", false);
    }
  } catch (e) {
    console.error(e);
    // Authenticated sessions must not silently fall back to demo data.
    A.showBanner?.("טעינה מהשרת נכשלה. בדקו את החיבור ונסו שוב.", true);
    A.toast("טעינה מהשרת נכשלה");
  } finally {
    A.showSkeleton?.(false);
  }

  const sub = document.getElementById("subline");
  if (sub) sub.textContent = `${user.name} · ${user.email}`;

  wireApiActions(A);
  try {
    A.render();
  } catch (e) {
    console.error(e);
    A.showBanner?.("שגיאה בהצגת המסך. נסו לרענן.", true);
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }

  const syncOffline = () => {
    if (!navigator.onLine) {
      A.showBanner?.("אין חיבור לרשת — מוצגים נתונים שמורים במכשיר כשאפשר.", false);
    } else if (!hydrateOk) {
      A.showBanner?.("טעינה מהשרת נכשלה. בדקו את החיבור ונסו שוב.", true);
    } else {
      A.showBanner?.("", false);
    }
  };
  window.addEventListener("offline", syncOffline);
  window.addEventListener("online", () => {
    syncOffline();
    if (navigator.onLine && !hydrateOk) {
      // retry hydrate via banner button; also soft-refresh schedule if client
      A.toast("החיבור חזר");
    }
  });
  syncOffline();

  try {
    if (hydrateOk) {
      localStorage.setItem(
        "avivfit_offline_shell",
        JSON.stringify({ at: Date.now(), role: user.role, name: user.name }),
      );
    }
  } catch {
    /* ignore quota */
  }
}

async function start() {
  const demo = new URLSearchParams(location.search).get("demo");
  // Offline visual demos (no API): /?demo=visual|coach|admin — used for QA screenshots
  if (demo === "visual" || demo === "coach" || demo === "admin") {
    const isAdmin = demo === "admin";
    const isCoach = demo === "coach" || isAdmin;
    await bootApp(
      {
        id: isCoach ? "demo-coach" : "demo-client",
        name: isAdmin ? "אביב" : isCoach ? "מאמן" : "נועם",
        email: isAdmin ? "admin@avivfit.local" : isCoach ? "coach@avivfit.local" : "client@avivfit.local",
        role: isAdmin ? "admin" : isCoach ? "coach" : "client",
      } as SessionUser,
      { skipHydrate: true },
    );
    const A = window.__AVIVFIT__;
    if (A) {
      // Full OED library + foods for visual QA without requiring a live coach session
      await hydrateOfflineLibrary(A);
      await hydrateFoods(A);
      if (isCoach) {
        A.S.role = "coach";
        A.S.tab = "train";
        (A.S.sub as { lib?: string }).lib = "ex";
        if (isAdmin) (A.S as { isAdmin?: boolean }).isAdmin = true;
        A.S.hideRoleSwitch = false;
        const rb = document.querySelector(".rolebox") as HTMLElement | null;
        if (rb) rb.style.display = "";
      } else {
        A.S.role = "client";
        A.S.tab = "work";
      }
      A.render?.(true);
    }
    return;
  }

  const existing = localStorage.getItem("avivfit_token");
  if (existing) {
    try {
      const r = await me();
      await bootApp(r.user);
      return;
    } catch {
      setToken(null);
    }
  }
  // Invite deep link
  const hash = location.hash || "";
  const m = hash.match(/#\/invite\/([a-f0-9]+)/i);
  if (m) {
    authRoot.innerHTML = `<div class="auth-wrap"><div class="auth-card"><h1>השלמת הזמנה</h1><p>טוען הזמנה...</p></div></div>`;
    try {
      const inv = await api<{
        name: string;
        email: string;
        healthDeclarationText: string;
        onlineRequirements: string[];
      }>(`/invites/${m[1]}`);
      authRoot.innerHTML = `
        <div class="auth-wrap"><form class="auth-card" id="inv-form">
          <h1>ברוך הבא, ${inv.name}</h1>
          <p>השלם פרטים והצהרת בריאות כדי להיכנס ל-AVIVFIT.</p>
          <div class="field"><label>טלפון</label><input name="phone" placeholder="05x-xxxxxxx"></div>
          <div class="field"><label>גיל</label><input name="age" type="number" min="10" max="100"></div>
          <div class="field"><label>גובה (ס״מ)</label><input name="heightCm" type="number" min="100" max="250"></div>
          <div class="small muted" style="white-space:pre-wrap;max-height:160px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:10px">${inv.healthDeclarationText}</div>
          ${inv.onlineRequirements?.length ? `<p>דרישות אונליין: ${inv.onlineRequirements.join(" · ")}</p>` : ""}
          <label class="row"><input type="checkbox" name="consentTerms" required> אני מסכים/ה לתנאי השימוש</label>
          <label class="row"><input type="checkbox" name="consentMedical" required> אני מסכים/ה לעיבוד מידע רפואי</label>
          <div class="field"><label>חתימה (הקלד שם מלא)</label><input name="signatureData" required></div>
          <div class="auth-error" id="inv-err"></div>
          <button class="btn" type="submit">סיום והתחברות</button>
        </form></div>`;
      document.getElementById("inv-form")!.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target as HTMLFormElement);
        try {
          const r = await api<{ token: string; user: SessionUser }>(`/invites/${m[1]}/complete`, {
            method: "POST",
            json: {
              phone: String(fd.get("phone") || "") || undefined,
              age: fd.get("age") ? Number(fd.get("age")) : undefined,
              heightCm: fd.get("heightCm") ? Number(fd.get("heightCm")) : undefined,
              answers: {},
              signatureData: String(fd.get("signatureData")),
              consentMedical: true,
              consentTerms: true,
            },
          });
          setToken(r.token);
          history.replaceState(null, "", "/");
          await bootApp(r.user);
        } catch (err) {
          const el = document.getElementById("inv-err");
          if (el) el.textContent = (err as Error).message;
        }
      });
      return;
    } catch (err) {
      authView("email", "", (err as Error).message || "הזמנה לא תקינה");
      return;
    }
  }
  authView("email");
}

start();
