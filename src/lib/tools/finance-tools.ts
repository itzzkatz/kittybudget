import {
  GOAL_ACCENTS,
  addGoal,
  addTransaction,
  budgetStatus,
  contributeToGoal,
  goalsStatus,
  listTransactions,
  readFinance,
  summarize,
} from "@/lib/finance/store";
import { tool } from "langchain";
import { z } from "zod";

const fail = (error: unknown) =>
  JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) });

export const getFinanceSummary = tool(
  async () => {
    const data = await readFinance();
    return JSON.stringify({
      summary: summarize(data),
      budgets: budgetStatus(data),
      goals: goalsStatus(data),
    });
  },
  {
    name: "get_finance_summary",
    description:
      "Get the user's current personal finance overview: net balance, monthly income, monthly spending, budget remaining, spending by category, and savings goals progress.",
    schema: z.object({}),
  },
);

export const listTransactionsTool = tool(
  async ({ category, type, limit }) => {
    const items = await listTransactions({
      category: category ?? undefined,
      type: type ?? undefined,
      limit: limit ?? 25,
    });
    return JSON.stringify({ count: items.length, transactions: items });
  },
  {
    name: "list_transactions",
    description: "List the user's recent transactions, optionally filtered by category or type (income/expense).",
    schema: z.object({
      category: z.string().nullable().optional().describe("Category name, e.g. 'Dining & Boba', 'Groceries', 'Shopping & Cute Merch'."),
      type: z.enum(["income", "expense"]).nullable().optional().describe("Filter by income or expense."),
      limit: z.number().int().positive().max(100).nullable().optional().describe("Max rows to return (default 25)."),
    }),
  },
);

export const addTransactionTool = tool(
  async ({ description, amount, category, type, date }) => {
    try {
      const result = await addTransaction({
        description,
        amount,
        category,
        type: type ?? "expense",
        date: date ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "add_transaction",
    description:
      "Record a new expense or income transaction in the user's tracker. Categories include Groceries, Dining & Boba, Rent & Bills, Shopping & Cute Merch, Transport, Subscriptions, or Income.",
    schema: z.object({
      description: z.string().describe("What the money was for, e.g. 'Strawberry matcha at Boba Cat'."),
      amount: z.number().positive().describe("Amount in USD, positive."),
      category: z.string().describe("Spending category."),
      type: z.enum(["income", "expense"]).nullable().optional().describe("Defaults to expense."),
      date: z.string().nullable().optional().describe("YYYY-MM-DD; defaults to today."),
    }),
  },
);

export const getBudgetStatus = tool(
  async () => {
    const data = await readFinance();
    const budgets = budgetStatus(data);
    return JSON.stringify({
      month: data.month,
      budgets,
      overBudget: budgets.filter((b) => b.status === "over budget").map((b) => b.category),
      nearLimit: budgets.filter((b) => b.status === "near limit").map((b) => b.category),
    });
  },
  {
    name: "get_budget_status",
    description:
      "Get this month's budget for each category with amount spent, remaining, percent used, and whether it is over budget, near limit, or on track.",
    schema: z.object({}),
  },
);

export const contributeToGoalTool = tool(
  async ({ goal, amount }) => {
    try {
      const result = await contributeToGoal(goal, amount);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "contribute_to_goal",
    description:
      "Add money to one of the user's savings goals (e.g. 'Tokyo Sanrio Puroland Trip', 'Emergency Kitty Fund', 'New Studio Gear'). Returns the updated goal progress.",
    schema: z.object({
      goal: z.string().describe("Goal name or id."),
      amount: z.number().positive().describe("Amount in USD to add."),
    }),
  },
);

export const createSavingsGoalTool = tool(
  async ({ name, target, saved, accent, targetDate, note }) => {
    try {
      const result = await addGoal({
        name,
        target,
        saved: saved ?? 0,
        accent: accent ?? "pink",
        targetDate: targetDate ?? undefined,
        note: note ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "create_savings_goal",
    description:
      "Create a new custom savings goal in the user's KittyBudget tracker with a title, target amount in USD, optional starting saved amount, optional Sanrio character color theme (pink, blue, rose, lavender, yellow, mint), optional target date (YYYY-MM-DD), and optional short note.",
    schema: z.object({
      name: z.string().describe("Goal title, e.g. 'Nintendo Switch' or 'Kyoto Tea Trip'."),
      target: z.number().positive().describe("Target amount in USD, positive."),
      saved: z.number().min(0).nullable().optional().describe("Starting saved amount in USD (defaults to 0)."),
      accent: z
        .enum(GOAL_ACCENTS)
        .nullable()
        .optional()
        .describe("Sanrio theme: pink (Hello Kitty), blue (Cinnamoroll), rose (My Melody), lavender (Kuromi), yellow (Pompompurin), mint (Keroppi)."),
      targetDate: z.string().nullable().optional().describe("Optional target date in YYYY-MM-DD format."),
      note: z.string().nullable().optional().describe("Optional short note about the goal."),
    }),
  },
);

export const financeTools = [
  getFinanceSummary,
  listTransactionsTool,
  addTransactionTool,
  getBudgetStatus,
  contributeToGoalTool,
  createSavingsGoalTool,
];
