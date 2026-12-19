import {
  BUILDER_WIDGET_TYPES,
  GOAL_ACCENTS,
  addBuilderTransaction,
  addPlanNote,
  addWidget,
  clearBuilderWorkspace,
  configureLayout,
  contributeToBuilderGoal,
  createSavingsGoal,
  deleteBudgetCategory,
  deleteBuilderTransaction,
  deletePlanNote,
  deleteSavingsGoal,
  getBuilderWorkspaceState,
  removeWidget,
  setWorkspaceProfile,
  togglePlanNote,
  updateSavingsGoal,
  upsertBudgetCategory,
} from "@/lib/builder/store";
import type { RunnableConfig } from "@langchain/core/runnables";
import { tool } from "langchain";
import { z } from "zod";

const wsIdFrom = (config?: RunnableConfig) =>
  String((config?.configurable as { workspaceId?: string } | undefined)?.workspaceId ?? "default");

const fail = (error: unknown) =>
  JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) });

export const getWorkspaceStateTool = tool(
  async (_input, config) => {
    try {
      const state = await getBuilderWorkspaceState(wsIdFrom(config));
      return JSON.stringify({ ok: true, state });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "get_workspace_state",
    description: "Read the visitor's current custom KittyBudget canvas (profile, active live cards, goals, budgets, transactions, checklist notes, and computed summary).",
    schema: z.object({}),
  },
);

export const setWorkspaceProfileTool = tool(
  async ({ title, monthlyIncome, currency, focusSummary }, config) => {
    try {
      const { result } = await setWorkspaceProfile(wsIdFrom(config), {
        title: title ?? undefined,
        monthlyIncome: monthlyIncome ?? undefined,
        currency: currency ?? undefined,
        focusSummary: focusSummary ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "set_workspace_profile",
    description: "Set the visitor's workspace title, monthly income, currency, and short focus summary.",
    schema: z.object({
      title: z.string().nullable().optional().describe("Custom title for the workspace, e.g. 'Tokyo & Savings Plan'."),
      monthlyIncome: z.number().min(0).nullable().optional().describe("Monthly income amount."),
      currency: z.string().nullable().optional().describe("3-letter currency code, default USD."),
      focusSummary: z.string().nullable().optional().describe("Short one-line subtitle describing the user's financial focus."),
    }),
  },
);

export const addWidgetTool = tool(
  async ({ widget, width, position }, config) => {
    try {
      const span = width === "half" ? 1 : width === "full" ? 2 : undefined;
      const { result } = await addWidget(wsIdFrom(config), widget, {
        span,
        position: position ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "add_widget",
    description:
      "Add a modular live card to the visitor's live canvas: kpis (Summary KPIs), goals (Savings Goals), budgets (Budget Categories), transactions (Recent Transactions), cashflow (Monthly Cash Flow & Savings Rate), or notes (Personal Financial Plan & Action Checklist). You can also pass goal:<goalId> (or a savings goal's name) to put that goal's Savings Jar live card back on the canvas.",
    schema: z.object({
      widget: z.string().describe("Live card type to add: kpis, goals, budgets, transactions, cashflow, notes, or goal:<goalId> for a savings goal Savings Jar live card."),
      width: z.enum(["half", "full"]).nullable().optional().describe("Optional width: half (1 column) or full (2 columns)."),
      position: z.number().int().min(0).nullable().optional().describe("Optional 0-based index in the live card order."),
    }),
  },
);

export const removeWidgetTool = tool(
  async ({ widget }, config) => {
    try {
      const { result } = await removeWidget(wsIdFrom(config), widget);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "remove_widget",
    description: "Remove a live card (or a savings goal Savings Jar live card via goal:<goalId>; the goal itself stays) from the visitor's live canvas.",
    schema: z.object({
      widget: z.string().describe("Live card type to remove, or goal:<goalId>."),
    }),
  },
);

export const configureLayoutTool = tool(
  async ({ order, halfWidthWidgets, fullWidthWidgets, splitRatio, swapped }, config) => {
    try {
      const spans: Partial<Record<(typeof BUILDER_WIDGET_TYPES)[number], 1 | 2>> = {};
      for (const w of halfWidthWidgets ?? []) spans[w] = 1;
      for (const w of fullWidthWidgets ?? []) spans[w] = 2;
      const { result } = await configureLayout(wsIdFrom(config), {
        order: order ?? undefined,
        spans: Object.keys(spans).length > 0 ? spans : undefined,
        splitRatio: splitRatio ?? undefined,
        swapped: swapped ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "configure_layout",
    description: "Reorder live cards, set live cards to half/full width, adjust the stacked chat height (25-75% of the workspace height), or swap chat and canvas top/bottom.",
    schema: z.object({
      order: z.array(z.enum(BUILDER_WIDGET_TYPES)).nullable().optional().describe("Desired live card order."),
      halfWidthWidgets: z.array(z.enum(BUILDER_WIDGET_TYPES)).nullable().optional().describe("Live cards to set to half width."),
      fullWidthWidgets: z.array(z.enum(BUILDER_WIDGET_TYPES)).nullable().optional().describe("Live cards to set to full width."),
      splitRatio: z.number().min(25).max(75).nullable().optional().describe("Top pane height percentage (25-75)."),
      swapped: z.boolean().nullable().optional().describe("True to place chat on the bottom and canvas on top."),
    }),
  },
);

export const createSavingsGoalTool = tool(
  async ({ name, target, saved, accent, targetDate, note }, config) => {
    try {
      const { result } = await createSavingsGoal(wsIdFrom(config), {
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
    description: "Create a custom savings goal on the visitor's canvas (automatically adds the Savings Goals live card if not yet shown, AND gives the new goal its own dedicated Savings Jar live card, goal:<goalId>, that starts as an empty jar when saved is 0 and fills with coins and bills as money is saved. Leave saved empty or 0 unless the user says they already saved something).",
    schema: z.object({
      name: z.string().describe("Goal title, e.g. 'Tokyo Trip' or 'Emergency Fund'."),
      target: z.number().positive().describe("Target amount in USD."),
      saved: z.number().min(0).nullable().optional().describe("Starting saved amount, defaults to 0."),
      accent: z.enum(GOAL_ACCENTS).nullable().optional().describe("Sanrio color theme: pink, blue, rose, lavender, yellow, mint."),
      targetDate: z.string().nullable().optional().describe("Optional target date YYYY-MM-DD."),
      note: z.string().nullable().optional().describe("Optional short note."),
    }),
  },
);

export const updateSavingsGoalTool = tool(
  async ({ id, name, target, saved, accent, targetDate, note }, config) => {
    try {
      const { result } = await updateSavingsGoal(wsIdFrom(config), {
        id,
        name: name ?? undefined,
        target: target ?? undefined,
        saved: saved ?? undefined,
        accent: accent ?? undefined,
        targetDate: targetDate ?? undefined,
        note: note ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "update_savings_goal",
    description: "Update an existing savings goal by id or name.",
    schema: z.object({
      id: z.string().describe("Goal id or current name."),
      name: z.string().nullable().optional(),
      target: z.number().positive().nullable().optional(),
      saved: z.number().min(0).nullable().optional(),
      accent: z.enum(GOAL_ACCENTS).nullable().optional(),
      targetDate: z.string().nullable().optional(),
      note: z.string().nullable().optional(),
    }),
  },
);

export const contributeToGoalTool = tool(
  async ({ goal, amount }, config) => {
    try {
      const { result } = await contributeToBuilderGoal(wsIdFrom(config), goal, amount);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "contribute_to_goal",
    description: "Add money to an existing savings goal on the visitor's canvas.",
    schema: z.object({
      goal: z.string().describe("Goal id or name."),
      amount: z.number().positive().describe("Amount to add."),
    }),
  },
);

export const deleteSavingsGoalTool = tool(
  async ({ id }, config) => {
    try {
      const { result } = await deleteSavingsGoal(wsIdFrom(config), id);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "delete_savings_goal",
    description: "Delete a savings goal by id or name.",
    schema: z.object({
      id: z.string().describe("Goal id or name."),
    }),
  },
);

export const upsertBudgetCategoryTool = tool(
  async ({ category, limit, spent }, config) => {
    try {
      const { result } = await upsertBudgetCategory(wsIdFrom(config), {
        category,
        limit,
        spent: spent ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "upsert_budget_category",
    description: "Create or update a monthly budget category (automatically adds the Budget Categories live card if not yet shown).",
    schema: z.object({
      category: z.string().describe("Category name, e.g. 'Rent', 'Groceries', 'Dining & Boba'."),
      limit: z.number().min(0).describe("Monthly budget limit in USD."),
      spent: z.number().min(0).nullable().optional().describe("Optional amount already spent this month."),
    }),
  },
);

export const deleteBudgetCategoryTool = tool(
  async ({ category }, config) => {
    try {
      const { result } = await deleteBudgetCategory(wsIdFrom(config), category);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "delete_budget_category",
    description: "Delete a budget category by id or name.",
    schema: z.object({
      category: z.string().describe("Category name or id."),
    }),
  },
);

export const addTransactionTool = tool(
  async ({ description, amount, category, type, date }, config) => {
    try {
      const { result } = await addBuilderTransaction(wsIdFrom(config), {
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
    description: "Add an expense or income entry (automatically adds the Recent Transactions live card if not yet shown).",
    schema: z.object({
      description: z.string().describe("What the entry was for."),
      amount: z.number().positive().describe("Amount in USD."),
      category: z.string().describe("Category name."),
      type: z.enum(["income", "expense"]).nullable().optional(),
      date: z.string().nullable().optional().describe("YYYY-MM-DD, defaults to today."),
    }),
  },
);

export const deleteTransactionTool = tool(
  async ({ id }, config) => {
    try {
      const { result } = await deleteBuilderTransaction(wsIdFrom(config), id);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "delete_transaction",
    description: "Delete a transaction by id.",
    schema: z.object({
      id: z.string(),
    }),
  },
);

export const addPlanNoteTool = tool(
  async ({ text, tag }, config) => {
    try {
      const { result } = await addPlanNote(wsIdFrom(config), {
        text,
        tag: tag ?? undefined,
      });
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "add_plan_note",
    description: "Add an action item or financial plan note to the checklist live card (automatically adds the Action Checklist live card if not yet shown).",
    schema: z.object({
      text: z.string().describe("Action item or note text."),
      tag: z.string().nullable().optional().describe("Optional short tag like 'Monthly', 'Savings', or 'Habit'."),
    }),
  },
);

export const togglePlanNoteTool = tool(
  async ({ id }, config) => {
    try {
      const { result } = await togglePlanNote(wsIdFrom(config), id);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "toggle_plan_note",
    description: "Check or uncheck a financial plan checklist item by id.",
    schema: z.object({
      id: z.string(),
    }),
  },
);

export const deletePlanNoteTool = tool(
  async ({ id }, config) => {
    try {
      const { result } = await deletePlanNote(wsIdFrom(config), id);
      return JSON.stringify({ ok: true, ...result });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "delete_plan_note",
    description: "Delete a checklist item by id.",
    schema: z.object({
      id: z.string(),
    }),
  },
);

export const clearWorkspaceTool = tool(
  async (_input, config) => {
    try {
      await clearBuilderWorkspace(wsIdFrom(config));
      return JSON.stringify({ ok: true, cleared: true });
    } catch (error) {
      return fail(error);
    }
  },
  {
    name: "clear_workspace",
    description: "Clear the visitor's canvas back to a completely blank state.",
    schema: z.object({}),
  },
);

export const builderTools = [
  getWorkspaceStateTool,
  setWorkspaceProfileTool,
  addWidgetTool,
  removeWidgetTool,
  configureLayoutTool,
  createSavingsGoalTool,
  updateSavingsGoalTool,
  contributeToGoalTool,
  deleteSavingsGoalTool,
  upsertBudgetCategoryTool,
  deleteBudgetCategoryTool,
  addTransactionTool,
  deleteTransactionTool,
  addPlanNoteTool,
  togglePlanNoteTool,
  deletePlanNoteTool,
  clearWorkspaceTool,
];
