import { promises as fs } from "node:fs";
import path from "node:path";

export const BUILDER_WIDGET_TYPES = [
  "kpis",
  "goals",
  "budgets",
  "transactions",
  "cashflow",
  "notes",
] as const;

export type BuilderWidgetType = (typeof BUILDER_WIDGET_TYPES)[number];

/** Per-goal Savings Jar live cards use ids shaped like goal:<goalId>. */
export type GoalJarCardId = `goal:${string}`;
export type BuilderCardId = BuilderWidgetType | GoalJarCardId;

export const GOAL_CARD_PREFIX = "goal:";

export function goalCardId(goalId: string): GoalJarCardId {
  return `${GOAL_CARD_PREFIX}${goalId}`;
}

export function isGoalCardId(id: unknown): id is GoalJarCardId {
  return typeof id === "string" && id.startsWith(GOAL_CARD_PREFIX) && id.length > GOAL_CARD_PREFIX.length;
}

export function isCoreWidgetId(id: unknown): id is BuilderWidgetType {
  return typeof id === "string" && (BUILDER_WIDGET_TYPES as readonly string[]).includes(id);
}

/** A layout entry is valid if it is a core live card or a jar card for an existing goal. */
function isValidCardId(id: unknown, goalIds: Set<string>): id is BuilderCardId {
  if (isCoreWidgetId(id)) return true;
  if (isGoalCardId(id)) return goalIds.has(id.slice(GOAL_CARD_PREFIX.length));
  return false;
}

function sanitizeWidgets(
  widgets: unknown,
  goals: { id: string }[],
): BuilderWidgetConfig[] {
  if (!Array.isArray(widgets)) return [];
  const goalIds = new Set(goals.map((g) => g.id));
  const seen = new Set<string>();
  const out: BuilderWidgetConfig[] = [];
  for (const w of widgets as Partial<BuilderWidgetConfig>[]) {
    const id = w?.id;
    if (!isValidCardId(id, goalIds) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      span: w.span === 1 ? 1 : w.span === 2 ? 2 : defaultSpanFor(id),
      collapsed: Boolean(w.collapsed),
    });
  }
  return out;
}

export const GOAL_ACCENTS = [
  "pink",
  "blue",
  "rose",
  "lavender",
  "yellow",
  "mint",
] as const;

export type GoalAccent = (typeof GOAL_ACCENTS)[number];

export type BuilderWidgetConfig = {
  id: BuilderCardId;
  span: 1 | 2;
  collapsed: boolean;
};

export type BuilderProfile = {
  title: string;
  monthlyIncome: number;
  currency: string;
  focusSummary: string;
};

export type BuilderGoal = {
  id: string;
  name: string;
  target: number;
  saved: number;
  accent: GoalAccent;
  targetDate?: string;
  note?: string;
};

export type BuilderBudget = {
  id: string;
  category: string;
  limit: number;
  spent: number;
  color: string;
};

export type BuilderTransaction = {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  category: string;
};

export type BuilderNote = {
  id: string;
  text: string;
  done: boolean;
  tag?: string;
};

export type BuilderWorkspace = {
  version: 1;
  /** 2 = stacked layout (splitRatio is the top pane height, 25-75). */
  layoutVersion?: number;
  revision: number;
  updatedAt: string;
  profile: BuilderProfile;
  layout: {
    widgets: BuilderWidgetConfig[];
    splitRatio: number;
    swapped: boolean;
  };
  goals: BuilderGoal[];
  budgets: BuilderBudget[];
  transactions: BuilderTransaction[];
  notes: BuilderNote[];
};

export type BuilderGoalWithProgress = BuilderGoal & {
  remaining: number;
  percentComplete: number;
};

export type BuilderBudgetStatus = BuilderBudget & {
  totalSpent: number;
  remaining: number;
  percentUsed: number;
  status: "over budget" | "near limit" | "on track";
};

export type BuilderWorkspaceState = BuilderWorkspace & {
  summary: {
    monthlyIncome: number;
    monthlySpending: number;
    budgetTotal: number;
    budgetRemaining: number;
    netMonthly: number;
    savingsRate: number;
    totalSaved: number;
    totalGoalTarget: number;
    goalProgressPct: number;
    completedNotes: number;
    totalNotes: number;
  };
  budgetStatus: BuilderBudgetStatus[];
  goalsStatus: BuilderGoalWithProgress[];
};

const BUDGET_PALETTE = [
  "#FF7EB6",
  "#9AD5FF",
  "#7ED6B5",
  "#C6A8FF",
  "#FFE082",
  "#FFA07A",
];

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sanitizeWorkspaceId(raw?: string | null): string {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 64);
  return cleaned.length >= 4 ? cleaned : "default";
}

function fileForWorkspace(wsId: string): string {
  return path.join("/tmp", `kittybudget-ws-${sanitizeWorkspaceId(wsId)}.json`);
}

function clampSplit(n: number): number {
  if (!Number.isFinite(n)) return 44;
  return Math.max(25, Math.min(75, Math.round(n * 10) / 10));
}

function normalizeAccent(input?: string | null): GoalAccent {
  const q = String(input ?? "").trim().toLowerCase();
  if ((GOAL_ACCENTS as readonly string[]).includes(q)) return q as GoalAccent;
  if (q.includes("cinnamoroll")) return "blue";
  if (q.includes("melody")) return "rose";
  if (q.includes("kuromi") || q.includes("purple")) return "lavender";
  if (q.includes("pompom") || q.includes("gold")) return "yellow";
  if (q.includes("keroppi") || q.includes("green")) return "mint";
  return "pink";
}

function defaultSpanFor(type: BuilderCardId): 1 | 2 {
  if (type === "kpis" || type === "transactions" || type === "cashflow") return 2;
  return 1;
}

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function createEmptyWorkspace(revision = 0): BuilderWorkspace {
  return {
    version: 1,
    revision,
    updatedAt: new Date().toISOString(),
    profile: {
      title: "My KittyBudget",
      monthlyIncome: 0,
      currency: "USD",
      focusSummary: "",
    },
    layoutVersion: 2,
    layout: {
      widgets: [],
      splitRatio: 44,
      swapped: false,
    },
    goals: [],
    budgets: [],
    transactions: [],
    notes: [],
  };
}

// Per-workspace write queue so concurrent tool calls never race.
const locks = new Map<string, Promise<unknown>>();
function withLock<T>(wsId: string, fn: () => Promise<T>): Promise<T> {
  const key = sanitizeWorkspaceId(wsId);
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

export async function readBuilderWorkspace(wsId: string): Promise<BuilderWorkspace> {
  const file = fileForWorkspace(wsId);
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<BuilderWorkspace>;
    const base = createEmptyWorkspace(parsed.revision ?? 0);
    // Workspaces saved before the stacked layout kept a side-by-side ratio.
    const stacked = parsed.layoutVersion === 2;
    const goals = Array.isArray(parsed.goals) ? parsed.goals : [];
    return {
      ...base,
      ...parsed,
      layoutVersion: 2,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      layout: {
        widgets: sanitizeWidgets(parsed.layout?.widgets, goals),
        splitRatio: stacked ? clampSplit(parsed.layout?.splitRatio ?? 44) : 44,
        swapped: stacked ? Boolean(parsed.layout?.swapped) : false,
      },
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return createEmptyWorkspace(0);
    }
    throw error;
  }
}

async function writeBuilderWorkspace(wsId: string, data: BuilderWorkspace): Promise<void> {
  const file = fileForWorkspace(wsId);
  const tmp = file + ".tmp";
  const body = JSON.stringify(data, null, 2) + "\n";
  await fs.writeFile(tmp, body, "utf8");
  await fs.rename(tmp, file);
}

function mutateWorkspace<T>(
  wsId: string,
  fn: (data: BuilderWorkspace) => T,
): Promise<{ result: T; state: BuilderWorkspaceState }> {
  return withLock(wsId, async () => {
    const data = await readBuilderWorkspace(wsId);
    const result = fn(data);
    data.revision = (data.revision ?? 0) + 1;
    data.updatedAt = new Date().toISOString();
    await writeBuilderWorkspace(wsId, data);
    return { result, state: computeBuilderState(data) };
  });
}

function ensureWidget(data: BuilderWorkspace, type: BuilderCardId, span?: 1 | 2) {
  if (!data.layout.widgets.some((w) => w.id === type)) {
    data.layout.widgets.push({
      id: type,
      span: span ?? defaultSpanFor(type),
      collapsed: false,
    });
  }
}

function goalWithProgress(g: BuilderGoal): BuilderGoalWithProgress {
  return {
    ...g,
    remaining: round2(Math.max(0, g.target - g.saved)),
    percentComplete: g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0,
  };
}

export function computeBuilderState(data: BuilderWorkspace): BuilderWorkspaceState {
  const txExpenseByCat = new Map<string, number>();
  let uncategorizedTxExpenses = 0;
  let txIncome = 0;
  const knownCats = new Set(data.budgets.map((b) => b.category.toLowerCase()));

  for (const t of data.transactions) {
    if (t.type === "income") {
      txIncome += t.amount;
    } else {
      const k = t.category.toLowerCase();
      if (knownCats.has(k)) {
        txExpenseByCat.set(k, (txExpenseByCat.get(k) ?? 0) + t.amount);
      } else {
        uncategorizedTxExpenses += t.amount;
      }
    }
  }

  const budgetStatus: BuilderBudgetStatus[] = data.budgets.map((b) => {
    const txSpent = txExpenseByCat.get(b.category.toLowerCase()) ?? 0;
    const totalSpent = round2((b.spent ?? 0) + txSpent);
    const remaining = round2(b.limit - totalSpent);
    const pct = b.limit > 0 ? Math.round((totalSpent / b.limit) * 100) : 0;
    return {
      ...b,
      totalSpent,
      remaining,
      percentUsed: pct,
      status: totalSpent > b.limit ? "over budget" : pct >= 80 ? "near limit" : "on track",
    };
  });

  const goalsStatus = data.goals.map(goalWithProgress);
  const monthlyIncome = round2(data.profile.monthlyIncome || txIncome);
  const budgetTotal = round2(data.budgets.reduce((s, b) => s + b.limit, 0));
  const monthlySpending = round2(
    budgetStatus.reduce((s, b) => s + b.totalSpent, 0) + uncategorizedTxExpenses,
  );
  const netMonthly = round2(monthlyIncome - monthlySpending);
  const savingsRate =
    monthlyIncome > 0 ? Math.max(-100, Math.min(100, Math.round((netMonthly / monthlyIncome) * 100))) : 0;
  const totalSaved = round2(data.goals.reduce((s, g) => s + g.saved, 0));
  const totalGoalTarget = round2(data.goals.reduce((s, g) => s + g.target, 0));
  const goalProgressPct =
    totalGoalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalGoalTarget) * 100)) : 0;

  return {
    ...data,
    summary: {
      monthlyIncome,
      monthlySpending,
      budgetTotal,
      budgetRemaining: round2(budgetTotal - monthlySpending),
      netMonthly,
      savingsRate,
      totalSaved,
      totalGoalTarget,
      goalProgressPct,
      completedNotes: data.notes.filter((n) => n.done).length,
      totalNotes: data.notes.length,
    },
    budgetStatus,
    goalsStatus,
  };
}

export async function getBuilderWorkspaceState(wsId: string): Promise<BuilderWorkspaceState> {
  const data = await readBuilderWorkspace(wsId);
  return computeBuilderState(data);
}

export async function hydrateBuilderWorkspace(
  wsId: string,
  incoming: Partial<BuilderWorkspace>,
): Promise<BuilderWorkspaceState> {
  return withLock(wsId, async () => {
    const current = await readBuilderWorkspace(wsId);
    const hasCurrentData =
      current.revision > 0 ||
      current.layout.widgets.length > 0 ||
      current.goals.length > 0 ||
      current.budgets.length > 0 ||
      current.transactions.length > 0 ||
      current.notes.length > 0;
    if (hasCurrentData && (incoming.revision ?? 0) <= current.revision) {
      return computeBuilderState(current);
    }
    const base = createEmptyWorkspace(Math.max(1, incoming.revision ?? 1));
    const stacked = incoming.layoutVersion === 2;
    const merged: BuilderWorkspace = {
      ...base,
      layoutVersion: 2,
      profile: { ...base.profile, ...(incoming.profile ?? {}) },
      layout: {
        widgets: [],
        splitRatio: stacked ? clampSplit(incoming.layout?.splitRatio ?? 44) : 44,
        swapped: stacked ? Boolean(incoming.layout?.swapped) : false,
      },
      goals: Array.isArray(incoming.goals) ? incoming.goals : [],
      budgets: Array.isArray(incoming.budgets) ? incoming.budgets : [],
      transactions: Array.isArray(incoming.transactions) ? incoming.transactions : [],
      notes: Array.isArray(incoming.notes) ? incoming.notes : [],
      updatedAt: new Date().toISOString(),
    };
    merged.layout.widgets = sanitizeWidgets(incoming.layout?.widgets, merged.goals);
    await writeBuilderWorkspace(wsId, merged);
    return computeBuilderState(merged);
  });
}

export async function setWorkspaceProfile(
  wsId: string,
  input: Partial<BuilderProfile>,
) {
  return mutateWorkspace(wsId, (data) => {
    if (input.title !== undefined && String(input.title).trim()) {
      data.profile.title = String(input.title).trim().slice(0, 80);
    }
    if (input.monthlyIncome !== undefined) {
      const n = Number(input.monthlyIncome);
      if (!Number.isFinite(n) || n < 0) throw new Error("Monthly income must be zero or more.");
      data.profile.monthlyIncome = round2(n);
    }
    if (input.currency !== undefined && String(input.currency).trim()) {
      data.profile.currency = String(input.currency).trim().toUpperCase().slice(0, 6);
    }
    if (input.focusSummary !== undefined) {
      data.profile.focusSummary = String(input.focusSummary).trim().slice(0, 180);
    }
    return { profile: data.profile };
  });
}

/** Resolve "goal:<id>", a goal id, or a goal name to that goal's jar live card id. */
function resolveCardId(data: BuilderWorkspace, raw: string): BuilderCardId | null {
  const value = String(raw ?? "").trim();
  if (isCoreWidgetId(value)) return value;
  const candidate = isGoalCardId(value) ? value.slice(GOAL_CARD_PREFIX.length) : value;
  const q = candidate.toLowerCase();
  const goal =
    data.goals.find((g) => g.id === candidate) ??
    data.goals.find((g) => g.name.toLowerCase() === q) ??
    (q ? data.goals.find((g) => g.name.toLowerCase().includes(q)) : undefined);
  return goal ? goalCardId(goal.id) : null;
}

export async function addWidget(
  wsId: string,
  requested: BuilderCardId | string,
  opts: { span?: 1 | 2; position?: number } = {},
) {
  return mutateWorkspace(wsId, (data) => {
    const type = resolveCardId(data, requested);
    if (!type) {
      throw new Error(`Unknown live card "${requested}".`);
    }
    const existing = data.layout.widgets.find((w) => w.id === type);
    if (existing) {
      if (opts.span === 1 || opts.span === 2) existing.span = opts.span;
      existing.collapsed = false;
      return { widget: existing, alreadyExisted: true };
    }
    const widget: BuilderWidgetConfig = {
      id: type,
      span: opts.span === 1 || opts.span === 2 ? opts.span : defaultSpanFor(type),
      collapsed: false,
    };
    if (typeof opts.position === "number" && opts.position >= 0 && opts.position <= data.layout.widgets.length) {
      data.layout.widgets.splice(opts.position, 0, widget);
    } else {
      data.layout.widgets.push(widget);
    }
    return { widget, alreadyExisted: false };
  });
}

export async function removeWidget(wsId: string, requested: BuilderCardId | string) {
  return mutateWorkspace(wsId, (data) => {
    const type = resolveCardId(data, requested) ?? requested;
    const idx = data.layout.widgets.findIndex((w) => w.id === type);
    if (idx === -1) return { removed: null };
    const [removed] = data.layout.widgets.splice(idx, 1);
    return { removed };
  });
}

export async function configureLayout(
  wsId: string,
  input: {
    order?: BuilderCardId[];
    spans?: Partial<Record<string, 1 | 2>>;
    collapsed?: Partial<Record<string, boolean>>;
    splitRatio?: number;
    swapped?: boolean;
  },
) {
  return mutateWorkspace(wsId, (data) => {
    if (Array.isArray(input.order) && input.order.length > 0) {
      const byId = new Map(data.layout.widgets.map((w) => [w.id, w]));
      const next: BuilderWidgetConfig[] = [];
      const goalIds = new Set(data.goals.map((g) => g.id));
      const seen = new Set<BuilderCardId>();
      for (const id of input.order) {
        if (isValidCardId(id, goalIds) && !seen.has(id)) {
          next.push(byId.get(id) ?? { id, span: defaultSpanFor(id), collapsed: false });
          seen.add(id);
        }
      }
      for (const w of data.layout.widgets) {
        if (!seen.has(w.id)) next.push(w);
      }
      data.layout.widgets = next;
    }
    if (input.spans) {
      for (const [k, v] of Object.entries(input.spans)) {
        const w = data.layout.widgets.find((item) => item.id === k);
        if (w && (v === 1 || v === 2)) w.span = v;
      }
    }
    if (input.collapsed) {
      for (const [k, v] of Object.entries(input.collapsed)) {
        const w = data.layout.widgets.find((item) => item.id === k);
        if (w && typeof v === "boolean") w.collapsed = v;
      }
    }
    if (typeof input.splitRatio === "number") {
      data.layout.splitRatio = clampSplit(input.splitRatio);
      data.layoutVersion = 2;
    }
    if (typeof input.swapped === "boolean") {
      data.layout.swapped = input.swapped;
      data.layoutVersion = 2;
    }
    return { layout: data.layout };
  });
}

export async function createSavingsGoal(
  wsId: string,
  input: { name: string; target: number; saved?: number; accent?: string; targetDate?: string; note?: string },
) {
  return mutateWorkspace(wsId, (data) => {
    const name = String(input.name ?? "").trim();
    if (!name) throw new Error("Goal title is required.");
    const target = Number(input.target);
    if (!Number.isFinite(target) || target <= 0) throw new Error("Target amount must be greater than zero.");
    const saved = input.saved === undefined || input.saved === null ? 0 : Number(input.saved);
    if (!Number.isFinite(saved) || saved < 0) throw new Error("Starting saved amount must be zero or more.");
    const accent = normalizeAccent(input.accent);
    const targetDate =
      input.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate.trim())
        ? input.targetDate.trim()
        : undefined;
    const note = input.note ? String(input.note).trim().slice(0, 120) || undefined : undefined;
    const goal: BuilderGoal = {
      id: "bg" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      target: round2(target),
      saved: round2(saved),
      accent,
      ...(targetDate ? { targetDate } : {}),
      ...(note ? { note } : {}),
    };
    data.goals.push(goal);
    ensureWidget(data, "goals");
    // Every new savings goal also gets its own Savings Jar live card.
    ensureWidget(data, goalCardId(goal.id), 1);
    return { goal: goalWithProgress(goal) };
  });
}

export async function updateSavingsGoal(
  wsId: string,
  input: { id: string; name?: string; target?: number; saved?: number; accent?: string; targetDate?: string | null; note?: string | null },
) {
  return mutateWorkspace(wsId, (data) => {
    const q = input.id.trim().toLowerCase();
    const match =
      data.goals.find((g) => g.id === input.id) ??
      data.goals.find((g) => g.name.toLowerCase() === q) ??
      data.goals.find((g) => g.name.toLowerCase().includes(q));
    if (!match) throw new Error(`Savings goal "${input.id}" not found.`);
    if (input.name !== undefined) {
      const name = String(input.name).trim();
      if (!name) throw new Error("Goal title cannot be empty.");
      match.name = name;
    }
    if (input.target !== undefined) {
      const target = Number(input.target);
      if (!Number.isFinite(target) || target <= 0) throw new Error("Target amount must be greater than zero.");
      match.target = round2(target);
    }
    if (input.saved !== undefined) {
      const saved = Number(input.saved);
      if (!Number.isFinite(saved) || saved < 0) throw new Error("Saved amount must be zero or more.");
      match.saved = round2(saved);
    }
    if (input.accent !== undefined) match.accent = normalizeAccent(input.accent);
    if (input.targetDate !== undefined) {
      const td = input.targetDate ? String(input.targetDate).trim() : "";
      if (!td) delete match.targetDate;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(td)) match.targetDate = td;
    }
    if (input.note !== undefined) {
      const note = input.note ? String(input.note).trim().slice(0, 120) : "";
      if (!note) delete match.note;
      else match.note = note;
    }
    return { goal: goalWithProgress(match) };
  });
}

export async function contributeToBuilderGoal(wsId: string, goal: string, amount: number) {
  return mutateWorkspace(wsId, (data) => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) throw new Error("Contribution must be greater than zero.");
    const q = goal.trim().toLowerCase();
    const match =
      data.goals.find((g) => g.id === goal) ??
      data.goals.find((g) => g.name.toLowerCase() === q) ??
      data.goals.find((g) => g.name.toLowerCase().includes(q));
    if (!match) throw new Error(`No savings goal matches "${goal}".`);
    match.saved = round2(match.saved + value);
    return { goal: goalWithProgress(match), reached: match.saved >= match.target };
  });
}

export async function deleteSavingsGoal(wsId: string, idOrName: string) {
  return mutateWorkspace(wsId, (data) => {
    const q = idOrName.trim().toLowerCase();
    const idx = data.goals.findIndex((g) => g.id === idOrName || g.name.toLowerCase() === q);
    if (idx === -1) throw new Error(`Savings goal "${idOrName}" not found.`);
    const [removed] = data.goals.splice(idx, 1);
    data.layout.widgets = data.layout.widgets.filter((w) => w.id !== goalCardId(removed.id));
    return { removed };
  });
}

export async function reorderBuilderGoals(wsId: string, ids: string[]) {
  return mutateWorkspace(wsId, (data) => {
    const byId = new Map(data.goals.map((g) => [g.id, g]));
    const next: BuilderGoal[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const g = byId.get(id);
      if (g && !seen.has(id)) {
        next.push(g);
        seen.add(id);
      }
    }
    for (const g of data.goals) if (!seen.has(g.id)) next.push(g);
    data.goals = next;
    return { goals: data.goals.map(goalWithProgress) };
  });
}

export async function upsertBudgetCategory(
  wsId: string,
  input: { category: string; limit: number; spent?: number; color?: string },
) {
  return mutateWorkspace(wsId, (data) => {
    const category = String(input.category ?? "").trim();
    if (!category) throw new Error("Category name is required.");
    const limit = Number(input.limit);
    if (!Number.isFinite(limit) || limit < 0) throw new Error("Budget limit must be zero or more.");
    const spent = input.spent !== undefined && input.spent !== null ? Number(input.spent) : undefined;
    if (spent !== undefined && (!Number.isFinite(spent) || spent < 0)) {
      throw new Error("Spent amount must be zero or more.");
    }
    const existing = data.budgets.find((b) => b.category.toLowerCase() === category.toLowerCase());
    if (existing) {
      existing.category = category;
      existing.limit = round2(limit);
      if (spent !== undefined) existing.spent = round2(spent);
      if (input.color) existing.color = input.color;
      ensureWidget(data, "budgets");
      return { budget: existing, updated: true };
    }
    const budget: BuilderBudget = {
      id: "bb" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      category,
      limit: round2(limit),
      spent: spent !== undefined ? round2(spent) : 0,
      color: input.color || BUDGET_PALETTE[data.budgets.length % BUDGET_PALETTE.length],
    };
    data.budgets.push(budget);
    ensureWidget(data, "budgets");
    return { budget, updated: false };
  });
}

export async function deleteBudgetCategory(wsId: string, idOrCategory: string) {
  return mutateWorkspace(wsId, (data) => {
    const q = idOrCategory.trim().toLowerCase();
    const idx = data.budgets.findIndex((b) => b.id === idOrCategory || b.category.toLowerCase() === q);
    if (idx === -1) throw new Error(`Budget category "${idOrCategory}" not found.`);
    const [removed] = data.budgets.splice(idx, 1);
    return { removed };
  });
}

export async function addBuilderTransaction(
  wsId: string,
  input: { description: string; amount: number; category: string; type?: "income" | "expense"; date?: string },
) {
  return mutateWorkspace(wsId, (data) => {
    const description = String(input.description ?? "").trim();
    if (!description) throw new Error("Description is required.");
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be greater than zero.");
    const type = input.type === "income" ? "income" : "expense";
    const category = String(input.category ?? "").trim() || (type === "income" ? "Income" : "General");
    const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : localToday();
    const tx: BuilderTransaction = {
      id: "bt" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date,
      description,
      amount: round2(amount),
      type,
      category,
    };
    data.transactions.push(tx);
    data.transactions.sort((a, b) => b.date.localeCompare(a.date));
    ensureWidget(data, "transactions");
    return { transaction: tx };
  });
}

export async function deleteBuilderTransaction(wsId: string, id: string) {
  return mutateWorkspace(wsId, (data) => {
    const idx = data.transactions.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error(`Transaction "${id}" not found.`);
    const [removed] = data.transactions.splice(idx, 1);
    return { removed };
  });
}

export async function addPlanNote(
  wsId: string,
  input: { text: string; tag?: string; done?: boolean },
) {
  return mutateWorkspace(wsId, (data) => {
    const text = String(input.text ?? "").trim();
    if (!text) throw new Error("Checklist item text is required.");
    const note: BuilderNote = {
      id: "bn" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text: text.slice(0, 180),
      done: Boolean(input.done),
      ...(input.tag ? { tag: String(input.tag).trim().slice(0, 28) } : {}),
    };
    data.notes.push(note);
    ensureWidget(data, "notes");
    return { note };
  });
}

export async function togglePlanNote(wsId: string, id: string) {
  return mutateWorkspace(wsId, (data) => {
    const match = data.notes.find((n) => n.id === id);
    if (!match) throw new Error(`Checklist item "${id}" not found.`);
    match.done = !match.done;
    return { note: match };
  });
}

export async function deletePlanNote(wsId: string, id: string) {
  return mutateWorkspace(wsId, (data) => {
    const idx = data.notes.findIndex((n) => n.id === id);
    if (idx === -1) throw new Error(`Checklist item "${id}" not found.`);
    const [removed] = data.notes.splice(idx, 1);
    return { removed };
  });
}

export async function clearBuilderWorkspace(wsId: string) {
  return withLock(wsId, async () => {
    const current = await readBuilderWorkspace(wsId);
    const fresh = createEmptyWorkspace((current.revision ?? 0) + 1);
    await writeBuilderWorkspace(wsId, fresh);
    return { result: { cleared: true }, state: computeBuilderState(fresh) };
  });
}
