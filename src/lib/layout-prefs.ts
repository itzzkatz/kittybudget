export type ViewMode = "split" | "tracker" | "chat";
export type CoreWidgetId = "kpis" | "budgets" | "goals" | "transactions";
/** Per-goal Savings Jar live cards use ids shaped like goal:<goalId>. */
export type GoalCardId = `goal:${string}`;
export type WidgetId = CoreWidgetId | GoalCardId;

export const GOAL_CARD_PREFIX = "goal:";

export function goalCardId(goalId: string): WidgetId {
  return (GOAL_CARD_PREFIX + goalId) as WidgetId;
}

export function isGoalCardId(id: string): boolean {
  return typeof id === "string" && id.startsWith(GOAL_CARD_PREFIX) && id.length > GOAL_CARD_PREFIX.length;
}

export function goalIdFromCardId(id: string): string {
  return id.slice(GOAL_CARD_PREFIX.length);
}

export const LAYOUT_STORAGE_KEY = "kittybudget.layout.v2";
const LEGACY_LAYOUT_STORAGE_KEY = "kittybudget.layout.v1";

export const ALL_WIDGET_IDS: CoreWidgetId[] = ["kpis", "budgets", "goals", "transactions"];

export type WorkspaceLayout = {
  view: ViewMode;
  /** Height percentage of the TOP pane in the stacked layout (25-75). */
  splitRatio: number;
  swapped: boolean;
  widgetOrder: WidgetId[];
  widgetSpans: Partial<Record<WidgetId, 1 | 2>>;
  widgetCollapsed: Partial<Record<WidgetId, boolean>>;
  /**
   * Demo View goal ids this browser has already seen. Goals that appear later
   * (created via + New Goal or Office Kitty chat) get their own Savings Jar live card.
   */
  knownGoalIds?: string[];
};

export const DEFAULT_LAYOUT: WorkspaceLayout = {
  view: "split",
  splitRatio: 44,
  swapped: false,
  widgetOrder: ["kpis", "budgets", "goals", "transactions"],
  widgetSpans: {
    kpis: 2,
    budgets: 1,
    goals: 1,
    transactions: 2,
  },
  widgetCollapsed: {
    kpis: false,
    budgets: false,
    goals: false,
    transactions: false,
  },
};

export function clampSplit(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_LAYOUT.splitRatio;
  return Math.max(25, Math.min(75, Math.round(n * 10) / 10));
}

export function loadLayout(): WorkspaceLayout {
  if (typeof window === "undefined") return DEFAULT_LAYOUT;
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      // Migrate widget preferences from the old side-by-side layout, but start
      // the new stacked layout at its default chat-on-top height.
      const legacy = window.localStorage.getItem(LEGACY_LAYOUT_STORAGE_KEY);
      if (!legacy) return DEFAULT_LAYOUT;
      const old = JSON.parse(legacy) as Partial<WorkspaceLayout>;
      window.localStorage.setItem(
        LAYOUT_STORAGE_KEY,
        JSON.stringify({ ...old, splitRatio: DEFAULT_LAYOUT.splitRatio, swapped: false }),
      );
    }
    const stored = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!stored) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(stored) as Partial<WorkspaceLayout>;

    const view: ViewMode =
      parsed.view === "split" || parsed.view === "tracker" || parsed.view === "chat"
        ? parsed.view
        : DEFAULT_LAYOUT.view;

    const splitRatio = clampSplit(
      typeof parsed.splitRatio === "number" ? parsed.splitRatio : DEFAULT_LAYOUT.splitRatio,
    );

    const swapped = typeof parsed.swapped === "boolean" ? parsed.swapped : DEFAULT_LAYOUT.swapped;

    const rawOrder = Array.isArray(parsed.widgetOrder) ? parsed.widgetOrder : [];
    const seen = new Set<WidgetId>();
    const widgetOrder: WidgetId[] = [];
    for (const id of rawOrder) {
      if (typeof id !== "string" || seen.has(id as WidgetId)) continue;
      if ((ALL_WIDGET_IDS as string[]).includes(id) || isGoalCardId(id)) {
        widgetOrder.push(id as WidgetId);
        seen.add(id as WidgetId);
      }
    }
    for (const id of ALL_WIDGET_IDS) {
      if (!seen.has(id)) widgetOrder.push(id);
    }

    const widgetSpans: Partial<Record<WidgetId, 1 | 2>> = { ...DEFAULT_LAYOUT.widgetSpans };
    if (parsed.widgetSpans && typeof parsed.widgetSpans === "object") {
      for (const id of Object.keys(parsed.widgetSpans) as WidgetId[]) {
        if (!(ALL_WIDGET_IDS as string[]).includes(id) && !isGoalCardId(id)) continue;
        const v = parsed.widgetSpans[id];
        if (v === 1 || v === 2) widgetSpans[id] = v;
      }
    }

    const widgetCollapsed: Partial<Record<WidgetId, boolean>> = { ...DEFAULT_LAYOUT.widgetCollapsed };
    if (parsed.widgetCollapsed && typeof parsed.widgetCollapsed === "object") {
      for (const id of Object.keys(parsed.widgetCollapsed) as WidgetId[]) {
        if (!(ALL_WIDGET_IDS as string[]).includes(id) && !isGoalCardId(id)) continue;
        const v = parsed.widgetCollapsed[id];
        if (typeof v === "boolean") widgetCollapsed[id] = v;
      }
    }

    const knownGoalIds = Array.isArray(parsed.knownGoalIds)
      ? parsed.knownGoalIds.filter((id): id is string => typeof id === "string")
      : undefined;

    return { view, splitRatio, swapped, widgetOrder, widgetSpans, widgetCollapsed, knownGoalIds };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveLayout(layout: WorkspaceLayout): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota / private mode errors.
  }
}
