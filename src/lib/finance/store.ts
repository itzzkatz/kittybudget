import { constants, promises as fs } from "node:fs";
import path from "node:path";

export const CATEGORIES = [
  "Groceries",
  "Dining & Boba",
  "Rent & Bills",
  "Shopping & Cute Merch",
  "Transport",
  "Subscriptions",
] as const;

export const GOAL_ACCENTS = [
  "pink",
  "blue",
  "rose",
  "lavender",
  "yellow",
  "mint",
] as const;

export type GoalAccent = (typeof GOAL_ACCENTS)[number];

export type Transaction = {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  category: string;
};

export type Budget = { category: string; limit: number };

export type Goal = {
  id: string;
  name: string;
  target: number;
  saved: number;
  accent: GoalAccent;
  targetDate?: string;
  note?: string;
};

export type FinanceData = {
  currency: string;
  month: string;
  monthlyIncome: number;
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
};

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "finance.json");
const SEED_FILE = path.join(DATA_DIR, "finance.seed.json");
const TMP_FILE = path.join("/tmp", "kittybudget-finance.json");

// On Vercel (and other read-only serverless filesystems) the project directory
// can't be written, so persist to /tmp instead. /tmp is per instance and not
// durable, but keeps /api/finance and the chat tools working.
let useTmp: boolean | null = process.env.VERCEL ? true : null;

async function dataIsWritable(): Promise<boolean> {
  if (useTmp !== null) return !useTmp;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.access(DATA_DIR, constants.W_OK);
    useTmp = false;
  } catch {
    useTmp = true;
  }
  return !useTmp;
}

function isReadOnlyError(error: unknown) {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

// Serialize writes so concurrent requests don't clobber each other.
let queue: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function readSeed(): Promise<string> {
  for (const file of [DATA_FILE, SEED_FILE]) {
    try {
      return await fs.readFile(/* turbopackIgnore: true */ file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  throw new Error("Finance seed data (data/finance.seed.json) is missing");
}

export async function readFinance(): Promise<FinanceData> {
  const writable = await dataIsWritable();
  const file = writable ? DATA_FILE : TMP_FILE;
  try {
    return JSON.parse(await fs.readFile(/* turbopackIgnore: true */ file, "utf8")) as FinanceData;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const seed = await readSeed();
  if (writable) {
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.writeFile(DATA_FILE, seed);
    } catch (error) {
      if (!isReadOnlyError(error)) throw error;
      useTmp = true;
      await fs.writeFile(TMP_FILE, seed);
    }
  } else {
    await fs.writeFile(TMP_FILE, seed);
  }
  return JSON.parse(seed) as FinanceData;
}

async function writeFinance(data: FinanceData) {
  const body = JSON.stringify(data, null, 2) + "\n";
  const writable = await dataIsWritable();
  const target = writable ? DATA_FILE : TMP_FILE;
  try {
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = target + ".tmp";
    await fs.writeFile(tmp, body);
    await fs.rename(tmp, target);
  } catch (error) {
    if (!writable || !isReadOnlyError(error)) throw error;
    useTmp = true;
    await fs.writeFile(TMP_FILE, body);
  }
}

function mutate<T>(fn: (data: FinanceData) => T): Promise<T> {
  return withLock(async () => {
    const data = await readFinance();
    const result = fn(data);
    await writeFinance(data);
    return result;
  });
}

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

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

function goalWithProgress(g: Goal) {
  return {
    ...g,
    remaining: round2(Math.max(0, g.target - g.saved)),
    percentComplete: g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0,
  };
}

/** Match a category loosely (case-insensitive, partial) against known categories. */
export function resolveCategory(input: string, data: FinanceData): string | null {
  const q = input.trim().toLowerCase();
  const known = Array.from(new Set([...data.budgets.map((b) => b.category), ...CATEGORIES]));
  const exact = known.find((c) => c.toLowerCase() === q);
  if (exact) return exact;
  const partial = known.find((c) => c.toLowerCase().includes(q) || q.includes(c.toLowerCase()));
  if (partial) return partial;
  const aliases: Record<string, string> = {
    boba: "Dining & Boba",
    food: "Dining & Boba",
    dining: "Dining & Boba",
    restaurant: "Dining & Boba",
    grocery: "Groceries",
    rent: "Rent & Bills",
    bills: "Rent & Bills",
    utilities: "Rent & Bills",
    shopping: "Shopping & Cute Merch",
    merch: "Shopping & Cute Merch",
    sanrio: "Shopping & Cute Merch",
    transit: "Transport",
    bus: "Transport",
    uber: "Transport",
    rideshare: "Transport",
    subscription: "Subscriptions",
    streaming: "Subscriptions",
  };
  for (const [key, value] of Object.entries(aliases)) if (q.includes(key)) return value;
  return null;
}

export function summarize(data: FinanceData) {
  const inMonth = data.transactions.filter((t) => t.date.startsWith(data.month));
  const income = round2(inMonth.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0));
  const spending = round2(inMonth.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0));
  const allIncome = data.transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const allSpending = data.transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const totalSaved = round2(data.goals.reduce((s, g) => s + g.saved, 0));
  const budgetTotal = round2(data.budgets.reduce((s, b) => s + b.limit, 0));
  return {
    month: data.month,
    currency: data.currency,
    monthlyIncome: income || data.monthlyIncome,
    plannedMonthlyIncome: data.monthlyIncome,
    monthlySpending: spending,
    netThisMonth: round2((income || data.monthlyIncome) - spending),
    netBalance: round2(allIncome - allSpending),
    totalSaved,
    budgetTotal,
    budgetRemaining: round2(budgetTotal - spending),
    transactionCount: data.transactions.length,
  };
}

export function budgetStatus(data: FinanceData) {
  return data.budgets.map((b) => {
    const spent = round2(
      data.transactions
        .filter((t) => t.type === "expense" && t.category === b.category && t.date.startsWith(data.month))
        .reduce((s, t) => s + t.amount, 0),
    );
    const remaining = round2(b.limit - spent);
    const pct = b.limit > 0 ? Math.round((spent / b.limit) * 100) : 0;
    return {
      category: b.category,
      limit: b.limit,
      spent,
      remaining,
      percentUsed: pct,
      status: spent > b.limit ? "over budget" : pct >= 80 ? "near limit" : "on track",
    };
  });
}

export function goalsStatus(data: FinanceData) {
  return data.goals.map(goalWithProgress);
}

export async function getFinanceState() {
  const data = await readFinance();
  return {
    ...data,
    summary: summarize(data),
    budgetStatus: budgetStatus(data),
    goalsStatus: goalsStatus(data),
    categories: Array.from(new Set([...data.budgets.map((b) => b.category), ...CATEGORIES])),
  };
}

export type AddTransactionInput = {
  description: string;
  amount: number;
  category: string;
  type?: "income" | "expense";
  date?: string;
};

export async function addTransaction(input: AddTransactionInput) {
  return mutate((data) => {
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be a positive number.");
    const description = String(input.description ?? "").trim();
    if (!description) throw new Error("Description is required.");
    const type = input.type === "income" ? "income" : "expense";
    let category = type === "income" ? "Income" : resolveCategory(String(input.category ?? ""), data);
    if (!category) category = String(input.category ?? "").trim() || "Other";
    const date =
      input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : localToday();
    const tx: Transaction = {
      id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date,
      description,
      amount: round2(amount),
      type,
      category,
    };
    data.transactions.push(tx);
    data.transactions.sort((a, b) => a.date.localeCompare(b.date));
    return { transaction: tx, budget: budgetStatus(data).find((b) => b.category === category) ?? null };
  });
}

export async function deleteTransaction(id: string) {
  return mutate((data) => {
    const idx = data.transactions.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error(`Transaction "${id}" not found.`);
    const [removed] = data.transactions.splice(idx, 1);
    return { removed };
  });
}

export async function updateBudget(category: string, limit: number) {
  return mutate((data) => {
    const value = Number(limit);
    if (!Number.isFinite(value) || value < 0) throw new Error("Budget limit must be zero or more.");
    const resolved = resolveCategory(category, data) ?? category.trim();
    const existing = data.budgets.find((b) => b.category === resolved);
    if (existing) existing.limit = round2(value);
    else data.budgets.push({ category: resolved, limit: round2(value) });
    return { budget: budgetStatus(data).find((b) => b.category === resolved) };
  });
}

export async function updateMonthlyIncome(amount: number) {
  return mutate((data) => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 0) throw new Error("Income must be zero or more.");
    data.monthlyIncome = round2(value);
    return { monthlyIncome: data.monthlyIncome };
  });
}

export type AddGoalInput = {
  name: string;
  target: number;
  saved?: number;
  accent?: string;
  targetDate?: string;
  note?: string;
};

export async function addGoal(input: AddGoalInput) {
  return mutate((data) => {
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
    const goal: Goal = {
      id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      target: round2(target),
      saved: round2(saved),
      accent,
      ...(targetDate ? { targetDate } : {}),
      ...(note ? { note } : {}),
    };
    data.goals.push(goal);
    return { goal: goalWithProgress(goal) };
  });
}

export type UpdateGoalInput = {
  id: string;
  name?: string;
  target?: number;
  saved?: number;
  accent?: string;
  targetDate?: string | null;
  note?: string | null;
};

export async function updateGoal(input: UpdateGoalInput) {
  return mutate((data) => {
    const match = data.goals.find((g) => g.id === input.id);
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
    if (input.accent !== undefined) {
      match.accent = normalizeAccent(input.accent);
    }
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

export async function deleteGoal(id: string) {
  return mutate((data) => {
    const idx = data.goals.findIndex((g) => g.id === id);
    if (idx === -1) throw new Error(`Savings goal "${id}" not found.`);
    const [removed] = data.goals.splice(idx, 1);
    return { removed };
  });
}

export async function reorderGoals(ids: string[]) {
  return mutate((data) => {
    if (!Array.isArray(ids)) throw new Error("ids must be an array.");
    const byId = new Map(data.goals.map((g) => [g.id, g]));
    const next: Goal[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const g = byId.get(id);
      if (g && !seen.has(id)) {
        next.push(g);
        seen.add(id);
      }
    }
    for (const g of data.goals) {
      if (!seen.has(g.id)) next.push(g);
    }
    data.goals = next;
    return { goals: goalsStatus(data) };
  });
}

export async function contributeToGoal(goal: string, amount: number) {
  return mutate((data) => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) throw new Error("Contribution must be a positive number.");
    const q = goal.trim().toLowerCase();
    const match =
      data.goals.find((g) => g.id === goal) ??
      data.goals.find((g) => g.name.toLowerCase() === q) ??
      data.goals.find((g) => g.name.toLowerCase().includes(q)) ??
      data.goals.find((g) => q.split(/\s+/).filter((w) => w.length > 3).some((w) => g.name.toLowerCase().includes(w)));
    if (!match) {
      throw new Error(`No savings goal matches "${goal}". Goals: ${data.goals.map((g) => g.name).join(", ")}`);
    }
    match.saved = round2(match.saved + value);
    return {
      goal: goalWithProgress(match),
      reached: match.saved >= match.target,
    };
  });
}

export async function listTransactions(opts: { category?: string; type?: string; limit?: number } = {}) {
  const data = await readFinance();
  let list = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date));
  if (opts.category) {
    const c = resolveCategory(opts.category, data) ?? opts.category;
    list = list.filter((t) => t.category.toLowerCase() === c.toLowerCase());
  }
  if (opts.type === "income" || opts.type === "expense") list = list.filter((t) => t.type === opts.type);
  if (opts.limit && opts.limit > 0) list = list.slice(0, opts.limit);
  return list;
}
