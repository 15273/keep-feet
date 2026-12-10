import { api, me, requestOtp, setToken, verifyOtp, type SessionUser } from "./api";

type Avivfit = {
  S: Record<string, unknown> & {
    role: string;
    tab: string;
    program: unknown[];
    member: Record<string, unknown>;
    health: { done: boolean; a: Record<string, unknown> };
    notifs: unknown[];
    run: string | null;
  };
  MEALS: Array<{
    n: string;
    t: string;
    items: Array<Record<string, unknown> & { eaten?: boolean; _id?: string }>;
  }>;
  EXTRA: unknown[];
  PROG: {
    weight: { vals: number[]; labs: string[] };
    steps: { vals: number[]; labs: string[] };
    girth: { measures: Record<string, number[]>; labs: string[]; cur: string };
  };
  CL: Array<Record<string, unknown>>;
  FOODS: unknown[];
  render: (force?: boolean) => void;
  toast: (m: string) => void;
  notify: (ty: string, txt: string, who?: string, cid?: string) => void;
  refreshTargets?: () => void;
};

declare global {
  interface Window {
    __AVIVFIT__?: Avivfit;
    __API_MAP__?: {
      programIds: Record<string, string>;
      menuItemIds: Record<string, string>;
      workoutLogId?: string;
      user?: SessionUser;
    };
  }
}

const authRoot = document.getElementById("auth-root")!;
const stage = document.getElementById("app-stage")!;

async function loadPrototype(): Promise<Avivfit> {
  const prototypeUrl = (await import("./prototype.js?url")).default;
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = prototypeUrl;
    s.onload = () => {
      if (!window.__AVIVFIT__) reject(new Error("prototype failed"));
      else resolve(window.__AVIVFIT__);
    };
    s.onerror = () => reject(new Error("failed to load prototype"));
    document.body.appendChild(s);
  });
}

function authView(step: "email" | "code", email = "", err = "", hint = "") {
  authRoot.innerHTML = `
  <div class="auth-wrap">
    <form class="auth-card" id="auth-form">
      <div class="logo" style="width:56px;height:56px;border-radius:50%;background:#fff;display:grid;place-items:center;overflow:hidden">
        <strong style="color:#121417;font-size:13px">AVIV</strong>
      </div>
      <h1>AVIVFIT</h1>
      <p>${step === "email" ? "התחברות עם קוד חד־פעמי למייל. אין הרשמה פתוחה — רק בהזמנת מאמן." : `שלחנו קוד אל ${email}`}</p>
      ${
        step === "email"
          ? `<div class="field"><label for="email">אימייל</label><input id="email" name="email" type="email" required value="${email}" placeholder="you@example.com" autocomplete="username"></div>`
          : `<div class="field"><label for="code">קוד בן 6 ספרות</label><input id="code" name="code" inputmode="numeric" pattern="[0-9]*" maxlength="6" required autocomplete="one-time-code"></div>
             <input type="hidden" name="email" value="${email}">`
      }
      <div class="auth-error">${err}</div>
      <button class="btn" type="submit">${step === "email" ? "שלחו לי קוד" : "התחברות"}</button>
      ${step === "code" ? `<button class="btn ghost" type="button" id="back">חזרה</button>` : ""}
      <div class="auth-hint">${hint || "בפיתוח: הקוד מופיע גם ב-Mailpit (פורט 8025) ובתשובת ה-API."}<br>דמו: client@avivfit.local · coach@avivfit.local · admin@avivfit.local</div>
    </form>
  </div>`;

  const form = document.getElementById("auth-form") as HTMLFormElement;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      if (step === "email") {
        const em = String(fd.get("email") || "").trim();
        const r = await requestOtp(em);
        authView("code", em, "", r.devCode ? `קוד לפיתוח: ${r.devCode}` : "");
      } else {
        const em = String(fd.get("email") || "").trim();
        const code = String(fd.get("code") || "").trim();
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
        limit: number;
        perDay: number;
      } | null;
    };
    programs: Array<{ id: string; name: string; day_label: string; status: string; sort_order: number }>;
    todayNutrition: { k: number; p: number; c: number; f: number };
    stepsYesterday: number;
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
        sets: number;
        reps: string;
        rest_sec: number;
        prescribed_weight: number;
        instructions: string[];
        anim_key: string;
        muscle_group: string;
        equipment: string;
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
    eaten: Array<{ menu_item_id: string | null; name: string }>;
  }>("/client/nutrition/today");

  const progress = await api<{
    weight: Array<{ logged_on: string; value: string }>;
    girths: Array<{ logged_on: string; area: string; value: string }>;
    steps: Array<{ logged_on: string; value: string }>;
  }>("/client/progress");

  A.S.role = user.role === "admin" ? "coach" : user.role;
  if (user.role === "client") A.S.role = "client";

  // membership
  if (home.client.membership) {
    const m = home.client.membership;
    A.S.member = {
      planId: "p1",
      plan: m.plan,
      kind: m.kind,
      limit: m.limit,
      perDay: m.perDay,
      perMonth: 0,
      until: String(m.until).slice(0, 10).split("-").reverse().join("/"),
      entries: m.entries,
    };
  }
  A.S.health.done = home.client.healthDone;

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

  // ensure LIB.ex has codes from server
  for (const p of program.programs) {
    for (const e of p.exercises) {
      const lib = (window.__AVIVFIT__ as unknown as { LIB: { ex: Array<Record<string, unknown>> } }).LIB;
      if (!lib.ex.find((x) => x.id === e.code)) {
        lib.ex.push({
          id: e.code,
          n: e.name_he,
          en: "",
          m: e.muscle_group,
          eq: e.equipment,
          an: e.anim_key,
          w: e.prescribed_weight,
          sets: e.sets,
          reps: e.reps,
          rest: e.rest_sec,
          hist: e.weightHistory || [],
          how: e.instructions || [],
        });
      } else {
        const x = lib.ex.find((x) => x.id === e.code)!;
        x.hist = e.weightHistory || x.hist;
        x.w = e.prescribed_weight;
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

  // progress
  if (progress.weight.length) {
    A.PROG.weight.vals = progress.weight.map((w) => Number(w.value));
    A.PROG.weight.labs = progress.weight.map((w) => w.logged_on.slice(5));
  }
  if (progress.steps.length) {
    A.PROG.steps.vals = progress.steps.map((s) => Number(s.value));
  }
  const girthMap: Record<string, number[]> = {};
  for (const g of progress.girths) {
    girthMap[g.area] = girthMap[g.area] || [];
    girthMap[g.area].push(Number(g.value));
  }
  if (Object.keys(girthMap).length) {
    A.PROG.girth.measures = girthMap;
    A.PROG.girth.cur = Object.keys(girthMap)[0];
  }

  // update live client display name in CL[0]
  if (A.CL[0]) {
    A.CL[0].n = home.client.name;
    A.CL[0].live = true;
  }

  window.__API_MAP__ = { programIds, menuItemIds, user };
}

async function hydrateCoach(A: Avivfit, user: SessionUser) {
  A.S.role = "coach";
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
      expired: boolean;
      frozen: boolean;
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

  A.CL.splice(0, A.CL.length);
  for (const c of clients.clients) {
    A.CL.push({
      id: c.id,
      n: c.name,
      phone: c.phone,
      planId: "p1",
      until: c.ends_at ? String(c.ends_at).slice(0, 10).split("-").reverse().join("/") : "",
      frozen: c.frozen,
      target: { k: c.target_kcal, p: 0, c: 0, f: 0 },
      kcal: Array(7).fill(c.avg_kcal || c.target_kcal),
      steps: Array(7).fill(6000),
      work: { done: c.workouts_week, plan: 4 },
      wt: [70],
      wl: ["היום"],
      girth: { טבור: [80], ירך: [55], זרוע: [32] },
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

  window.__API_MAP__ = { programIds: {}, menuItemIds: {}, user };
}

function wireApiActions(A: Avivfit) {
  // Capture important client actions and persist to API, while keeping prototype UX.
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
          if (a === "eat" || a === "eatmeal") {
            // prototype toggles eaten; we sync after a tick
            setTimeout(async () => {
              for (const meal of A.MEALS) {
                for (const item of meal.items) {
                  if (item.eaten && item._id) {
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
                        eaten: true,
                        source: "menu",
                      },
                    }).catch(() => undefined);
                  }
                }
              }
            }, 0);
          }
          if (a === "wgsave") {
            setTimeout(async () => {
              const last = A.PROG.weight.vals.at(-1);
              if (last) {
                await api("/client/measurements", {
                  method: "POST",
                  json: { mtype: "weight", value: last },
                });
              }
            }, 50);
          }
          if (a === "mssave") {
            setTimeout(async () => {
              const cur = A.PROG.girth.cur;
              const vals = A.PROG.girth.measures[cur];
              const last = vals?.at(-1);
              if (last != null) {
                await api("/client/measurements", {
                  method: "POST",
                  json: { mtype: "girth", area: cur, value: last },
                });
              }
            }, 50);
          }
          if (a === "open" && v) {
            // starting a workout when opening and pressing start is handled by prototype;
            // when status becomes active, create server log once.
            setTimeout(async () => {
              const prog = (A.S.program as Array<Record<string, unknown>>).find((p) => p.id === v);
              if (prog && prog.status === "active" && prog._serverId && !map.workoutLogId) {
                const r = await api<{ workoutLogId: string }>(
                  `/client/workouts/${prog._serverId}/start`,
                  { method: "POST" },
                );
                map.workoutLogId = r.workoutLogId;
              }
            }, 100);
          }
          if (a === "finish" || a === "doneok") {
            if (map.workoutLogId) {
              await api(`/client/workouts/${map.workoutLogId}/finish`, { method: "POST" });
              map.workoutLogId = undefined;
            }
          }
        }

        if (map.user.role === "coach" || map.user.role === "admin") {
          if (a === "nread" && v) {
            await api(`/coach/notifications/${v}/read`, { method: "POST" }).catch(() => undefined);
          }
          if (a === "nreadall") {
            await api("/coach/notifications/read-all", { method: "POST" }).catch(() => undefined);
          }
        }
      } catch (err) {
        console.warn("api action failed", a, err);
        A.toast("שמירה לשרת נכשלה — הנתונים נשמרו מקומית באב־טיפוס");
      }
    },
    true,
  );
}

async function bootApp(user: SessionUser) {
  authRoot.innerHTML = "";
  stage.hidden = false;
  const A = await loadPrototype();
  window.__API_MAP__ = { programIds: {}, menuItemIds: {}, user };

  try {
    if (user.role === "client") await hydrateClient(A, user);
    else await hydrateCoach(A, user);
  } catch (e) {
    console.error(e);
    A.toast("טעינה מהשרת חלקית — מציג נתוני דמו");
  }

  // Prefer API role; keep prototype role switch for demo of unstubbed screens,
  // but label subline with live user.
  const sub = document.getElementById("subline");
  if (sub) sub.textContent = `${user.name} · ${user.email}`;

  wireApiActions(A);
  A.render();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }
}

async function start() {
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
