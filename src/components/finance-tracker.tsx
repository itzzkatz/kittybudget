"use client";

import { BowIcon, HeartIcon, StarIcon } from "@/components/sanrio-icons";
import { useToast } from "@/components/toast";
import SavingsJarVisual from "@/components/savings-jar";
import { goalIdFromCardId, isGoalCardId, type WidgetId } from "@/lib/layout-prefs";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
  type FormEvent,
  type ReactNode,
} from "react";

type Transaction = {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  category: string;
};

type BudgetRow = {
  category: string;
  limit: number;
  spent: number;
  remaining: number;
  percentUsed: number;
  status: "over budget" | "near limit" | "on track";
};

export type GoalAccent = "pink" | "blue" | "rose" | "lavender" | "yellow" | "mint";

type GoalRow = {
  id: string;
  name: string;
  target: number;
  saved: number;
  accent: GoalAccent;
  targetDate?: string;
  note?: string;
  remaining: number;
  percentComplete: number;
};

export type FinanceState = {
  currency: string;
  month: string;
  monthlyIncome: number;
  transactions: Transaction[];
  budgets: { category: string; limit: number }[];
  goals: GoalRow[];
  summary: {
    monthlyIncome: number;
    monthlySpending: number;
    netThisMonth: number;
    netBalance: number;
    totalSaved: number;
    budgetTotal: number;
    budgetRemaining: number;
  };
  budgetStatus: BudgetRow[];
  goalsStatus: GoalRow[];
  categories: string[];
};

const CATEGORY_COLORS: Record<string, string> = {
  Groceries: "#7ED6B5",
  "Dining & Boba": "#FF7EB6",
  "Rent & Bills": "#9AD5FF",
  "Shopping & Cute Merch": "#C6A8FF",
  Transport: "#FFE082",
  Subscriptions: "#FFA07A",
  Income: "#7ED6B5",
};

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const shortDate = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

const fullDate = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function reorderList<T>(items: T[], fromItem: T, toItem: T): T[] {
  const fromIdx = items.indexOf(fromItem);
  const toIdx = items.indexOf(toItem);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return items;
  const next = [...items];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

function GripIcon() {
  return (
    <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="3" r="1.4" />
      <circle cx="8.5" cy="3" r="1.4" />
      <circle cx="3.5" cy="8" r="1.4" />
      <circle cx="8.5" cy="8" r="1.4" />
      <circle cx="3.5" cy="13" r="1.4" />
      <circle cx="8.5" cy="13" r="1.4" />
    </svg>
  );
}

async function postAction(body: Record<string, unknown>): Promise<FinanceState> {
  const res = await fetch("/api/finance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as FinanceState & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Request failed");
  return json;
}

type FinanceTrackerProps = {
  refreshKey: number;
  widgetOrder: WidgetId[];
  widgetSpans: Partial<Record<WidgetId, 1 | 2>>;
  widgetCollapsed: Partial<Record<WidgetId, boolean>>;
  onReorderWidgets: (nextOrder: WidgetId[]) => void;
  onToggleWidgetSpan: (id: WidgetId) => void;
  onToggleWidgetCollapse: (id: WidgetId) => void;
  onRemoveWidget?: (id: WidgetId) => void;
  onGoalsLoaded?: (goalIds: string[]) => void;
};

function useEscapeKey(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

export default function FinanceTracker({
  refreshKey,
  widgetOrder,
  widgetSpans,
  widgetCollapsed,
  onReorderWidgets,
  onToggleWidgetSpan,
  onToggleWidgetCollapse,
  onRemoveWidget,
  onGoalsLoaded,
}: FinanceTrackerProps) {
  const { toast } = useToast();
  const [state, setState] = useState<FinanceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [showAddTx, setShowAddTx] = useState(false);
  const [goalModal, setGoalModal] = useState<{ mode: "create" } | { mode: "edit"; goal: GoalRow } | null>(null);
  const [customGoal, setCustomGoal] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  // Widget drag state
  const [draggingWidget, setDraggingWidget] = useState<WidgetId | null>(null);
  const [dropTargetWidget, setDropTargetWidget] = useState<WidgetId | null>(null);

  // Goal card drag state
  const [draggingGoal, setDraggingGoal] = useState<string | null>(null);
  const [dropTargetGoal, setDropTargetGoal] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/finance", { cache: "no-store" });
      if (!res.ok) throw new Error(`Could not load finances (${res.status})`);
      setState((await res.json()) as FinanceState);
      setUpdatedAt(new Date());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      setState(await postAction(body));
      setUpdatedAt(new Date());
      setError(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (state && onGoalsLoaded) onGoalsLoaded(state.goalsStatus.map((g) => g.id));
  }, [state, onGoalsLoaded]);

  const transactions = useMemo(() => {
    if (!state) return [];
    return [...state.transactions]
      .filter((t) => filter === "all" || t.category === filter)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state, filter]);

  const filterOptions = useMemo(() => {
    if (!state) return [];
    return Array.from(new Set(state.transactions.map((t) => t.category)));
  }, [state]);

  // Pointer-based drag-and-drop for widgets (works smoothly on desktop, touch, and automated tests)
  const startWidgetDrag = (sourceId: WidgetId, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDraggingWidget(sourceId);
    let currentTarget: WidgetId | null = null;

    const findTarget = (x: number, y: number): WidgetId | null => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-widget-id]");
      const tid = el?.getAttribute("data-widget-id") as WidgetId | null;
      return tid && tid !== sourceId && widgetOrder.includes(tid) ? tid : null;
    };

    const onMove = (ev: PointerEvent) => {
      currentTarget = findTarget(ev.clientX, ev.clientY);
      setDropTargetWidget(currentTarget);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const finalTarget = findTarget(ev.clientX, ev.clientY) ?? currentTarget;
      if (finalTarget && finalTarget !== sourceId) {
        onReorderWidgets(reorderList(widgetOrder, sourceId, finalTarget));
      }
      setDraggingWidget(null);
      setDropTargetWidget(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Pointer-based drag-and-drop for goal cards
  const startGoalDrag = (sourceId: string, e: ReactPointerEvent) => {
    if (e.button !== 0 || !state) return;
    e.preventDefault();
    e.stopPropagation();
    setDraggingGoal(sourceId);
    const currentIds = state.goalsStatus.map((g) => g.id);
    const snapshotGoals = state.goalsStatus;
    let currentTarget: string | null = null;

    const findTarget = (x: number, y: number): string | null => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-goal-id]");
      const tid = el?.getAttribute("data-goal-id");
      return tid && tid !== sourceId && currentIds.includes(tid) ? tid : null;
    };

    const onMove = (ev: PointerEvent) => {
      currentTarget = findTarget(ev.clientX, ev.clientY);
      setDropTargetGoal(currentTarget);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const finalTarget = findTarget(ev.clientX, ev.clientY) ?? currentTarget;
      if (finalTarget && finalTarget !== sourceId) {
        const nextIds = reorderList(currentIds, sourceId, finalTarget);
        const byId = new Map(snapshotGoals.map((g) => [g.id, g]));
        const reordered = nextIds.map((id) => byId.get(id)!).filter(Boolean);
        setState((prev) => (prev ? { ...prev, goalsStatus: reordered, goals: reordered } : prev));
        void act({ action: "reorder_goals", ids: nextIds });
      }
      setDraggingGoal(null);
      setDropTargetGoal(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  if (!state) {
    return (
      <section className="kb-tracker" aria-label="Finance tracker">
        <div className="kb-loading">
          <BowIcon size={36} />
          <p>{error ?? "Loading your KittyBudget…"}</p>
        </div>
      </section>
    );
  }

  const s = state.summary;
  const monthLabel = new Date(state.month + "-15T12:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const renderWidget = (id: WidgetId) => {
    const span = widgetSpans[id] ?? (isGoalCardId(id) ? 1 : 2);
    const collapsed = widgetCollapsed[id] ?? false;
    const isDragging = draggingWidget === id;
    const isDropTarget = dropTargetWidget === id;

    const wrapWidget = (opts: {
      title: string;
      icon?: ReactNode;
      meta?: ReactNode;
      extraActions?: ReactNode;
      body: ReactNode;
    }) => (
      <article
        key={id}
        data-widget-id={id}
        data-widget-span={span}
        className={`kb-card kb-widget kb-widget-span-${span} ${isDragging ? "is-dragging" : ""} ${isDropTarget ? "is-drop-target" : ""} ${collapsed ? "is-collapsed" : ""}`}

      >
        <div className="kb-widget-bar">
          <div className="kb-widget-title-group">
            <span
              role="button"
              tabIndex={0}
              className="kb-drag-handle"
              data-drag-handle="widget"
              data-widget-handle={id}
              onPointerDown={(e) => startWidgetDrag(id, e)}
              aria-label={`Drag to reorder ${opts.title}`}
              title="Drag to reorder live card"
            >
              <GripIcon />
            </span>
            <h2 className="kb-widget-heading">
              {opts.icon}
              <span>{opts.title}</span>
            </h2>
            {opts.meta && <span className="kb-muted kb-widget-meta">{opts.meta}</span>}
          </div>
          <div className="kb-widget-controls">
            {opts.extraActions}
            <button
              type="button"
              className="kb-icon-btn kb-span-btn"
              onClick={() => onToggleWidgetSpan(id)}
              title={span === 2 ? "Switch to compact half-width" : "Expand to full width"}
              aria-label={`Toggle ${opts.title} width`}
            >
              {span === 2 ? "1/2" : "Full"}
            </button>
            <button
              type="button"
              className="kb-icon-btn"
              onClick={() => onToggleWidgetCollapse(id)}
              title={collapsed ? "Expand live card" : "Collapse live card"}
              aria-label={`${collapsed ? "Expand" : "Collapse"} ${opts.title}`}
              aria-expanded={!collapsed}
            >
              {collapsed ? "▸" : "▾"}
            </button>
          </div>
        </div>
        {!collapsed && <div className="kb-widget-body">{opts.body}</div>}
      </article>
    );

    if (isGoalCardId(id)) {
      const g = state.goalsStatus.find((goal) => goal.id === goalIdFromCardId(id));
      if (!g) return null;
      const reached = g.saved >= g.target;
      return wrapWidget({
        title: g.name,
        icon: <span aria-hidden="true">🫙</span>,
        meta: <span className={"kb-jar-pct" + (reached ? " is-reached" : "")}>{g.percentComplete}%</span>,
        extraActions: (
          <>
            <button
              type="button"
              className="kb-goal-icon-btn"
              title={"Edit " + g.name}
              aria-label={"Edit " + g.name}
              disabled={busy}
              onClick={() => setGoalModal({ mode: "edit", goal: g })}
            >
              ✎
            </button>
            <button
              type="button"
              className="kb-delete"
              title={"Remove " + g.name + " Savings Jar live card"}
              aria-label={"Remove " + g.name + " Savings Jar live card"}
              onClick={() => onRemoveWidget?.(id)}
            >
              ×
            </button>
          </>
        ),
        body: (
          <div className="kb-jar-card" data-jar-card={g.id}>
            <SavingsJarVisual saved={g.saved} target={g.target} percent={g.percentComplete} label={g.name} />
            <div className="kb-jar-card-info">
              <div className="kb-jar-card-amounts">
                <strong>{usd(g.saved)}</strong> <span className="kb-muted">/ {usd(g.target)}</span>
              </div>
              {(g.note || g.targetDate) && (
                <div className="kb-jar-card-note">
                  {g.note}
                  {g.note && g.targetDate ? " · " : ""}
                  {g.targetDate ? "Target " + fullDate(g.targetDate) : ""}
                </div>
              )}
              <div className="kb-bar">
                <div className="kb-bar-fill kb-goal-fill" style={{ width: g.percentComplete + "%" }} />
              </div>
              <span className="kb-muted">{reached ? "Goal reached! ✦" : usd(g.remaining) + " to go"}</span>
              <div className="kb-jar-card-actions">
                <input
                  className="kb-input kb-input-sm"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="$"
                  aria-label={"Amount to add to or withdraw from " + g.name}
                  value={customGoal[g.id] ?? ""}
                  onChange={(e) => setCustomGoal((c) => ({ ...c, [g.id]: e.target.value }))}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && !busy && Number(customGoal[g.id]) > 0) {
                      e.preventDefault();
                      const amt = Number(customGoal[g.id]);
                      if (await act({ action: "contribute_to_goal", goal: g.id, amount: amt })) {
                        setCustomGoal((c) => ({ ...c, [g.id]: "" }));
                        toast(`Added ${usd(amt)} to ${g.name}`);
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="kb-chip"
                  disabled={busy || !(Number(customGoal[g.id]) > 0)}
                  onClick={async () => {
                    const amt = Number(customGoal[g.id]);
                    if (await act({ action: "contribute_to_goal", goal: g.id, amount: amt })) {
                      setCustomGoal((c) => ({ ...c, [g.id]: "" }));
                      toast(`Added ${usd(amt)} to ${g.name}`);
                    }
                  }}
                >
                  Add
                </button>
                <button
                  type="button"
                  className="kb-chip kb-chip-ghost"
                  disabled={busy || !(Number(customGoal[g.id]) > 0) || g.saved <= 0}
                  title="Withdraw the entered amount from this jar"
                  onClick={async () => {
                    const amt = Number(customGoal[g.id]);
                    const next = Math.max(0, Math.round((g.saved - amt) * 100) / 100);
                    if (await act({ action: "update_goal", id: g.id, saved: next })) {
                      setCustomGoal((c) => ({ ...c, [g.id]: "" }));
                      toast(`Withdrew ${usd(Math.min(amt, g.saved))} from ${g.name}`, "info");
                    }
                  }}
                >
                  Withdraw
                </button>
              </div>
            </div>
          </div>
        ),
      });
    }

    if (id === "kpis") {
      return wrapWidget({
        title: "Summary KPIs",
        icon: <BowIcon size={16} />,
        meta: monthLabel,
        body: (
          <div className={`kb-kpis ${span === 1 ? "kb-kpis-compact" : ""}`}>
            <Kpi label="Net Balance" value={usd(s.netBalance)} accent="pink" icon={<BowIcon size={18} />} hint="Income minus spending" />
            <Kpi label="Monthly Income" value={usd(s.monthlyIncome)} accent="blue" icon={<StarIcon size={18} color="#9AD5FF" />} hint="This month" />
            <Kpi label="Monthly Spending" value={usd(s.monthlySpending)} accent="yellow" icon={<StarIcon size={18} />} hint={`${usd(Math.max(0, s.budgetRemaining))} budget left`} />
            <Kpi label="Total Saved" value={usd(s.totalSaved)} accent="lavender" icon={<HeartIcon size={18} color="#C6A8FF" />} hint={`${state.goalsStatus.length} savings goals`} />
          </div>
        ),
      });
    }

    if (id === "budgets") {
      return wrapWidget({
        title: "Budget Categories",
        icon: <StarIcon size={16} />,
        meta: `${usd(s.monthlySpending)} of ${usd(s.budgetTotal)}`,
        body: (
          <ul className="kb-budgets">
            {state.budgetStatus.map((b) => {
              const pct = Math.min(100, b.percentUsed);
              const over = b.status === "over budget";
              return (
                <li key={b.category} className="kb-budget">
                  <div className="kb-budget-row">
                    <span className="kb-budget-name">
                      <i style={{ background: CATEGORY_COLORS[b.category] ?? "#FF7EB6" }} />
                      {b.category}
                    </span>
                    <span className="kb-budget-amounts">
                      <strong>{usd(b.spent)}</strong> <span className="kb-muted">/ {usd(b.limit)}</span>
                      {over && <span className="kb-badge kb-badge-danger">Over budget</span>}
                      {!over && b.status === "near limit" && <span className="kb-badge kb-badge-warn">Near limit</span>}
                    </span>
                  </div>
                  <div className="kb-bar" role="progressbar" aria-valuenow={b.percentUsed} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`kb-bar-fill ${over ? "is-over" : b.status === "near limit" ? "is-near" : ""}`}
                      style={{ width: `${pct}%`, background: over ? undefined : CATEGORY_COLORS[b.category] }}
                    />
                  </div>
                  <div className="kb-budget-foot kb-muted">
                    {over ? `${usd(-b.remaining)} over` : `${usd(b.remaining)} left`} · {b.percentUsed}% used
                  </div>
                </li>
              );
            })}
          </ul>
        ),
      });
    }

    if (id === "goals") {
      return wrapWidget({
        title: "Savings Goals",
        icon: <HeartIcon size={16} />,
        meta: `${state.goalsStatus.length} goals`,
        extraActions: (
          <button
            type="button"
            className="kb-btn kb-btn-primary kb-btn-xs"
            onClick={() => setGoalModal({ mode: "create" })}
          >
            + New Goal
          </button>
        ),
        body: (
          <ul className="kb-goals">
            {state.goalsStatus.map((g) => {
              const isGoalDragging = draggingGoal === g.id;
              const isGoalDrop = dropTargetGoal === g.id;
              return (
                <li
                  key={g.id}
                  data-goal-id={g.id}
                  className={`kb-goal kb-goal-has-jar kb-goal-${g.accent} ${isGoalDragging ? "is-dragging" : ""} ${isGoalDrop ? "is-goal-drop-target" : ""}`}

                >
                  <div className="kb-budget-row">
                    <span className="kb-budget-name">
                      <span
                        role="button"
                        tabIndex={0}
                        className="kb-goal-drag"
                        data-goal-handle={g.id}
                        onPointerDown={(e) => startGoalDrag(g.id, e)}
                        aria-label={`Drag to reorder ${g.name}`}
                        title="Drag to reprioritize goal"
                      >
                        <GripIcon />
                      </span>
                      <span>{g.name}</span>
                    </span>
                    <span className="kb-goal-top-right">
                      <span className="kb-budget-amounts">
                        <strong>{usd(g.saved)}</strong> <span className="kb-muted">/ {usd(g.target)}</span>
                      </span>
                      <button
                        type="button"
                        className="kb-goal-icon-btn"
                        title={`Edit ${g.name}`}
                        aria-label={`Edit ${g.name}`}
                        disabled={busy}
                        onClick={() => setGoalModal({ mode: "edit", goal: g })}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="kb-delete"
                        title={`Delete ${g.name}`}
                        aria-label={`Delete ${g.name}`}
                        disabled={busy}
                        onClick={() => void act({ action: "delete_goal", id: g.id })}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                  <div className="kb-goal-jar">
                    <SavingsJarVisual compact saved={g.saved} target={g.target} percent={g.percentComplete} label={g.name} />
                    <div className="kb-goal-jar-main">
                  {(g.note || g.targetDate) && (
                    <div className="kb-goal-meta">
                      {g.note && <span className="kb-goal-note">{g.note}</span>}
                      {g.targetDate && <span className="kb-goal-date">Target {fullDate(g.targetDate)}</span>}
                    </div>
                  )}
                  <div className="kb-bar">
                    <div className="kb-bar-fill kb-goal-fill" style={{ width: `${g.percentComplete}%` }} />
                  </div>
                  <div className="kb-goal-foot">
                    <span className="kb-muted">
                      {g.saved >= g.target ? "Goal reached! ✦" : `${g.percentComplete}% · ${usd(g.remaining)} to go`}
                    </span>
                    <span className="kb-goal-actions">
                      <input
                        className="kb-input kb-input-sm"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="$"
                        aria-label={`Custom contribution to ${g.name}`}
                        value={customGoal[g.id] ?? ""}
                        onChange={(e) => setCustomGoal((c) => ({ ...c, [g.id]: e.target.value }))}
                        onKeyDown={async (e) => {
                          if (e.key === "Enter" && !busy && Number(customGoal[g.id]) > 0) {
                            e.preventDefault();
                            const amt = Number(customGoal[g.id]);
                            if (await act({ action: "contribute_to_goal", goal: g.id, amount: amt })) {
                              setCustomGoal((c) => ({ ...c, [g.id]: "" }));
                              toast(`Added ${usd(amt)} to ${g.name}`);
                            }
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="kb-chip"
                        disabled={busy || !(Number(customGoal[g.id]) > 0)}
                        onClick={async () => {
                          const amt = Number(customGoal[g.id]);
                          if (await act({ action: "contribute_to_goal", goal: g.id, amount: amt })) {
                            setCustomGoal((c) => ({ ...c, [g.id]: "" }));
                            toast(`Added ${usd(amt)} to ${g.name}`);
                          }
                        }}
                      >
                        Add
                      </button>
                    </span>
                  </div>
                  </div>
                  </div>
                </li>
              );
            })}
            {state.goalsStatus.length === 0 && (
              <li className="kb-empty-goals kb-muted">
                No savings goals yet — click <strong>+ New Goal</strong> to create your first Sanrio savings target!
              </li>
            )}
          </ul>
        ),
      });
    }

    return wrapWidget({
      title: "Recent Transactions",
      icon: <BowIcon size={15} />,
      meta: `${transactions.length} shown`,
      extraActions: (
        <select
          className="kb-input kb-select kb-select-xs"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All categories</option>
          {filterOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ),
      body: (
        <>
          <div className="kb-table-wrap">
            <table className="kb-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th className="kb-right">Amount</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="kb-muted">{shortDate(t.date)}</td>
                    <td>{t.description}</td>
                    <td>
                      <span className="kb-tag" style={{ borderColor: CATEGORY_COLORS[t.category] ?? "#F7CFE0" }}>
                        <i style={{ background: CATEGORY_COLORS[t.category] ?? "#FF7EB6" }} />
                        {t.category}
                      </span>
                    </td>
                    <td className={`kb-right kb-amount ${t.type === "income" ? "is-income" : ""}`}>
                      {t.type === "income" ? "+" : "−"}
                      {usd(t.amount)}
                    </td>
                    <td className="kb-right">
                      <button
                        type="button"
                        className="kb-delete"
                        title="Delete transaction"
                        aria-label={`Delete ${t.description}`}
                        disabled={busy}
                        onClick={async () => {
                          if (await act({ action: "delete_transaction", id: t.id })) {
                            toast(`Deleted "${t.description}"`, "info");
                          }
                        }}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="kb-muted kb-center">
                      No transactions in this category yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {updatedAt && (
            <p className="kb-synced kb-muted">
              Synced {updatedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}
            </p>
          )}
        </>
      ),
    });
  };

  return (
    <section className="kb-tracker" aria-label="Finance tracker">
      <header className="kb-tracker-header">
        <div className="kb-brand">
          <span className="kb-period-pill">{monthLabel}</span>
          <p className="kb-toolbar-sub">Personal finance overview</p>
        </div>
        <div className="kb-header-actions">
          <button
            type="button"
            className="kb-btn kb-btn-ghost"
            onClick={async () => {
              await load();
              toast("Tracker refreshed", "info");
            }}
            title="Refresh data"
          >
            ↻ Refresh
          </button>
          <button type="button" className="kb-btn kb-btn-secondary" onClick={() => setGoalModal({ mode: "create" })}>
            + New Goal
          </button>
          <button type="button" className="kb-btn kb-btn-primary" onClick={() => setShowAddTx(true)}>
            + Add Transaction
          </button>
        </div>
      </header>

      {error && <div className="kb-error">{error}</div>}

      <div className="kb-widget-grid" aria-label="Customizable finance live cards">
        {widgetOrder.map((id) => renderWidget(id))}
      </div>

      {showAddTx && (
        <AddTransactionModal
          categories={state.categories}
          busy={busy}
          onClose={() => setShowAddTx(false)}
          onSubmit={async (payload) => {
            if (await act({ action: "add_transaction", ...payload })) {
              setShowAddTx(false);
              toast(`Added ${payload.type === "income" ? "+" : ""}${usd(payload.amount)} · ${payload.description}`);
            }
          }}
        />
      )}

      {goalModal && (
        <GoalModal
          mode={goalModal.mode}
          initial={goalModal.mode === "edit" ? goalModal.goal : undefined}
          busy={busy}
          onClose={() => setGoalModal(null)}
          onSubmit={async (payload) => {
            if (goalModal.mode === "create") {
              if (await act({ action: "add_goal", ...payload })) {
                setGoalModal(null);
                toast(`Created savings jar: ${payload.name}`);
              }
            } else {
              if (await act({ action: "update_goal", id: goalModal.goal.id, ...payload })) {
                setGoalModal(null);
                toast(`Updated ${payload.name}`);
              }
            }
          }}
        />
      )}
    </section>
  );
}

function Kpi({ label, value, accent, icon, hint }: { label: string; value: string; accent: string; icon: ReactNode; hint: string }) {
  return (
    <div className={`kb-kpi kb-kpi-${accent}`}>
      <div className="kb-kpi-top">
        <span className="kb-kpi-label">{label}</span>
        {icon}
      </div>
      <div className="kb-kpi-value">{value}</div>
      <div className="kb-kpi-hint">{hint}</div>
    </div>
  );
}

function GoalModal({
  mode,
  initial,
  busy,
  onClose,
  onSubmit,
}: {
  mode: "create" | "edit";
  initial?: GoalRow;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    target: number;
    saved: number;
    accent: GoalAccent;
    targetDate: string;
    note: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [target, setTarget] = useState(initial ? String(initial.target) : "");
  const [saved, setSaved] = useState(initial ? String(initial.saved) : "0");
  const [accent] = useState<GoalAccent>(initial?.accent ?? "pink");
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  useEscapeKey(onClose);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onSubmit({
      name,
      target: Number(target),
      saved: saved === "" ? 0 : Number(saved),
      accent,
      targetDate,
      note,
    });
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <form
        className="kb-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        aria-label={mode === "create" ? "Create savings goal" : "Edit savings goal"}
      >
        <div className="kb-card-title">
          <h2>
            <HeartIcon size={18} /> {mode === "create" ? "New Savings Goal" : "Edit Savings Goal"}
          </h2>
          <button type="button" className="kb-delete" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <label className="kb-field">
          Goal title
          <input
            className="kb-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Nintendo Switch 2 or Kyoto Matcha Trip"
            required
            autoFocus
          />
        </label>

        <div className="kb-field-row">
          <label className="kb-field">
            Target amount ($)
            <input
              className="kb-input"
              type="number"
              min="1"
              step="0.01"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="400"
              required
            />
          </label>
          <label className="kb-field">
            Starting saved ($)
            <input
              className="kb-input"
              type="number"
              min="0"
              step="0.01"
              value={saved}
              onChange={(e) => setSaved(e.target.value)}
              placeholder="0"
            />
          </label>
        </div>

        <div className="kb-field-row">
          <label className="kb-field">
            Target date (optional)
            <input
              className="kb-input"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </label>
          <label className="kb-field">
            Short note (optional)
            <input
              className="kb-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Plushies & boba fund"
              maxLength={120}
            />
          </label>
        </div>

        <div className="kb-modal-actions">
          <button type="button" className="kb-btn kb-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="kb-btn kb-btn-primary" disabled={busy}>
            {mode === "create" ? "Create Goal ♡" : "Save Changes ♡"}
          </button>
        </div>
      </form>
    </div>
  );
}

function AddTransactionModal({
  categories,
  busy,
  onClose,
  onSubmit,
}: {
  categories: string[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: { description: string; amount: number; category: string; type: "income" | "expense"; date: string }) => Promise<void>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  useEscapeKey(onClose);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(categories[0] ?? "Dining & Boba");
  const [type, setType] = useState<"income" | "expense">("expense");
  const [date, setDate] = useState(today);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onSubmit({ description, amount: Number(amount), category, type, date });
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <form className="kb-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="kb-card-title">
          <h2>
            <BowIcon size={18} /> Add Transaction
          </h2>
          <button type="button" className="kb-delete" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <label className="kb-field">
          Description
          <input className="kb-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Strawberry matcha at Boba Cat" required autoFocus />
        </label>
        <div className="kb-field-row">
          <label className="kb-field">
            Amount (USD)
            <input className="kb-input" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </label>
          <label className="kb-field">
            Type
            <select className="kb-input" value={type} onChange={(e) => setType(e.target.value as "income" | "expense")}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
        </div>
        <div className="kb-field-row">
          <label className="kb-field">
            Category
            <select className="kb-input" value={category} onChange={(e) => setCategory(e.target.value)} disabled={type === "income"}>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="kb-field">
            Date
            <input className="kb-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <div className="kb-modal-actions">
          <button type="button" className="kb-btn kb-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="kb-btn kb-btn-primary" disabled={busy}>
            Save ♡
          </button>
        </div>
      </form>
    </div>
  );
}
