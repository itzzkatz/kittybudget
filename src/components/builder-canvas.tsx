"use client";

import { BowIcon, HeartIcon, StarIcon } from "@/components/sanrio-icons";
import { useToast } from "@/components/toast";
import SavingsJarVisual from "@/components/savings-jar";
import type {
  BuilderBudgetStatus,
  BuilderGoalWithProgress,
  BuilderCardId,
  BuilderWorkspaceState,
  GoalAccent,
} from "@/lib/builder/store";
import {
  useEffect,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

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

type BuilderCanvasProps = {
  state: BuilderWorkspaceState | null;
  busy: boolean;
  error: string | null;
  chatRunning: boolean;
  onAction: (body: Record<string, unknown>) => Promise<boolean>;
  onReorderWidgets: (order: BuilderCardId[]) => void;
  onToggleWidgetSpan: (id: BuilderCardId) => void;
  onToggleWidgetCollapse: (id: BuilderCardId) => void;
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

export default function BuilderCanvas({
  state,
  busy,
  error,
  chatRunning,
  onAction,
  onReorderWidgets,
  onToggleWidgetSpan,
  onToggleWidgetCollapse,
}: BuilderCanvasProps) {
  const [goalModal, setGoalModal] = useState<{ mode: "create" } | { mode: "edit"; goal: BuilderGoalWithProgress } | null>(null);
  const [budgetModal, setBudgetModal] = useState<{ mode: "create" } | { mode: "edit"; budget: BuilderBudgetStatus } | null>(null);
  const [showTxModal, setShowTxModal] = useState(false);
  const [customGoal, setCustomGoal] = useState<Record<string, string>>({});
  const [newNoteText, setNewNoteText] = useState("");
  const [newNoteTag, setNewNoteTag] = useState("");

  const { toast } = useToast();
  const [draggingWidget, setDraggingWidget] = useState<BuilderCardId | null>(null);
  const [dropTargetWidget, setDropTargetWidget] = useState<BuilderCardId | null>(null);
  const [draggingGoal, setDraggingGoal] = useState<string | null>(null);
  const [dropTargetGoal, setDropTargetGoal] = useState<string | null>(null);

  if (!state) {
    return (
      <section className="kb-tracker kb-blank-shell" aria-label="Custom finance canvas">
        <div className="kb-loading">
          <BowIcon size={36} />
          <p>{error ?? "Preparing your blank KittyBudget canvas…"}</p>
        </div>
      </section>
    );
  }

  const widgets = state.layout.widgets;
  const widgetOrder = widgets.map((w) => w.id);

  const startWidgetDrag = (sourceId: BuilderCardId, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDraggingWidget(sourceId);
    let currentTarget: BuilderCardId | null = null;

    const findTarget = (x: number, y: number): BuilderCardId | null => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-widget-id]");
      const tid = el?.getAttribute("data-widget-id") as BuilderCardId | null;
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

  const startGoalDrag = (sourceId: string, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDraggingGoal(sourceId);
    const currentIds = state.goalsStatus.map((g) => g.id);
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
        void onAction({ action: "reorder_goals", ids: nextIds });
      }
      setDraggingGoal(null);
      setDropTargetGoal(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Blank Canvas starting view
  if (widgets.length === 0) {
    return (
      <section className="kb-blank-canvas" aria-label="Blank KittyBudget canvas" data-canvas-state="empty">
        <div className="kb-blank-inner">
          <div className="kb-blank-motif" aria-hidden="true">
            <StarIcon size={18} />
            <BowIcon size={40} />
            <HeartIcon size={18} />
          </div>
          <h1>Your blank KittyBudget canvas</h1>
          <p className="kb-blank-lead">
            Tell Kitty about your income, bills, savings, goals, and your live cards will appear here
          </p>

          {chatRunning && (
            <div className="kb-live-pill">
              <span className="kb-live-dot" /> Building your custom layout live…
            </div>
          )}

          {error && <div className="kb-error">{error}</div>}
        </div>
      </section>
    );
  }

  const s = state.summary;

  const renderWidget = (cfg: { id: BuilderCardId; span: 1 | 2; collapsed: boolean }) => {
    const { id, span, collapsed } = cfg;
    const isDragging = draggingWidget === id;
    const isDropTarget = dropTargetWidget === id;

    const wrap = (opts: {
      title: string;
      icon: ReactNode;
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
              draggable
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
              title={span === 2 ? "Switch to half width" : "Expand to full width"}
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
            <button
              type="button"
              className="kb-delete"
              onClick={() => void onAction({ action: "remove_widget", widget: id })}
              title={`Remove ${opts.title}`}
              aria-label={`Remove ${opts.title}`}
            >
              ×
            </button>
          </div>
        </div>
        {!collapsed && <div className="kb-widget-body">{opts.body}</div>}
      </article>
    );

    if (typeof id === "string" && id.startsWith("goal:")) {
      const goalId = id.slice(5);
      const g = state.goalsStatus.find((goal) => goal.id === goalId);
      if (!g) return null;
      const reached = g.saved >= g.target;
      return wrap({
        title: g.name,
        icon: <span aria-hidden="true">🫙</span>,
        meta: (
          <span className={"kb-jar-pct" + (reached ? " is-reached" : "")}>{g.percentComplete}%</span>
        ),
        extraActions: (
          <button
            type="button"
            className="kb-goal-icon-btn"
            aria-label={"Edit " + g.name}
            title={"Edit " + g.name}
            disabled={busy}
            onClick={() => setGoalModal({ mode: "edit", goal: g })}
          >
            ✎
          </button>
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
              <span className="kb-muted">
                {reached ? "Goal reached! ✦" : usd(g.remaining) + " to go"}
              </span>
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
                      if (await onAction({ action: "contribute_to_goal", goal: g.id, amount: amt })) {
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
                    if (await onAction({ action: "contribute_to_goal", goal: g.id, amount: amt })) {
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
                    if (await onAction({ action: "update_goal", id: g.id, saved: next })) {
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
      return wrap({
        title: "Summary KPIs",
        icon: <BowIcon size={16} />,
        meta: state.profile.currency,
        body: (
          <div className={`kb-kpis ${span === 1 ? "kb-kpis-compact" : ""}`}>
            <Kpi label="Monthly Income" value={usd(s.monthlyIncome)} accent="blue" icon={<StarIcon size={18} color="#9AD5FF" />} hint="Planned / logged" />
            <Kpi label="Monthly Spending" value={usd(s.monthlySpending)} accent="yellow" icon={<StarIcon size={18} />} hint={`${usd(Math.max(0, s.budgetRemaining))} budget left`} />
            <Kpi label="Net Monthly" value={usd(s.netMonthly)} accent="pink" icon={<BowIcon size={18} />} hint={`${s.savingsRate}% savings rate`} />
            <Kpi label="Total Saved" value={usd(s.totalSaved)} accent="lavender" icon={<HeartIcon size={18} color="#C6A8FF" />} hint={`${state.goalsStatus.length} goals`} />
          </div>
        ),
      });
    }

    if (id === "cashflow") {
      const income = Math.max(s.monthlyIncome, s.monthlySpending, 1);
      const spendPct = Math.min(100, Math.round((s.monthlySpending / income) * 100));
      const leftoverPct = Math.max(0, 100 - spendPct);
      return wrap({
        title: "Monthly Cash Flow",
        icon: <StarIcon size={16} color="#7ED6B5" />,
        meta: `${s.savingsRate}% savings rate`,
        body: (
          <div className="kb-cashflow">
            <div className="kb-cashflow-row">
              <div>
                <span className="kb-muted">Income</span>
                <strong>{usd(s.monthlyIncome)}</strong>
              </div>
              <div>
                <span className="kb-muted">Spending</span>
                <strong>{usd(s.monthlySpending)}</strong>
              </div>
              <div>
                <span className="kb-muted">Available to Save</span>
                <strong className={s.netMonthly >= 0 ? "kb-positive" : "kb-negative"}>{usd(s.netMonthly)}</strong>
              </div>
            </div>
            <div className="kb-cashflow-bar" role="img" aria-label={`${spendPct}% spent, ${leftoverPct}% available to save`}>
              <div className="kb-cf-spend" style={{ width: `${spendPct}%` }} />
              <div className="kb-cf-save" style={{ width: `${leftoverPct}%` }} />
            </div>
            <div className="kb-cashflow-legend kb-muted">
              <span><i style={{ background: "#ff7eb6" }} /> Spending ({spendPct}%)</span>
              <span><i style={{ background: "#7ed6b5" }} /> Savings Cushion ({leftoverPct}%)</span>
              {s.totalGoalTarget > 0 && (
                <span>Goals funded: {s.goalProgressPct}% ({usd(s.totalSaved)} / {usd(s.totalGoalTarget)})</span>
              )}
            </div>
          </div>
        ),
      });
    }

    if (id === "budgets") {
      return wrap({
        title: "Budget Categories",
        icon: <StarIcon size={16} />,
        meta: `${usd(s.monthlySpending)} of ${usd(s.budgetTotal)}`,
        extraActions: (
          <button
            type="button"
            className="kb-btn kb-btn-primary kb-btn-xs"
            onClick={() => setBudgetModal({ mode: "create" })}
          >
            + Add Category
          </button>
        ),
        body: (
          <ul className="kb-budgets">
            {state.budgetStatus.map((b) => {
              const pct = Math.min(100, b.percentUsed);
              const over = b.status === "over budget";
              return (
                <li key={b.id} className="kb-budget">
                  <div className="kb-budget-row">
                    <span className="kb-budget-name">
                      <i style={{ background: b.color || "#FF7EB6" }} />
                      {b.category}
                    </span>
                    <span className="kb-goal-top-right">
                      <span className="kb-budget-amounts">
                        <strong>{usd(b.totalSpent)}</strong> <span className="kb-muted">/ {usd(b.limit)}</span>
                        {over && <span className="kb-badge kb-badge-danger">Over</span>}
                        {!over && b.status === "near limit" && <span className="kb-badge kb-badge-warn">Near</span>}
                      </span>
                      <button
                        type="button"
                        className="kb-goal-icon-btn"
                        aria-label={`Edit ${b.category} budget`}
                        onClick={() => setBudgetModal({ mode: "edit", budget: b })}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="kb-delete"
                        aria-label={`Delete ${b.category} budget`}
                        onClick={() => void onAction({ action: "delete_budget", id: b.id })}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                  <div className="kb-bar" role="progressbar" aria-valuenow={b.percentUsed} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`kb-bar-fill ${over ? "is-over" : b.status === "near limit" ? "is-near" : ""}`}
                      style={{ width: `${pct}%`, background: over ? undefined : b.color }}
                    />
                  </div>
                  <div className="kb-budget-foot kb-muted">
                    {over ? `${usd(-b.remaining)} over` : `${usd(b.remaining)} left`} · {b.percentUsed}% used
                  </div>
                </li>
              );
            })}
            {state.budgetStatus.length === 0 && (
              <li className="kb-empty-goals kb-muted">
                No budget categories yet — tell chat your monthly expenses or click <strong>+ Add Category</strong>.
              </li>
            )}
          </ul>
        ),
      });
    }

    if (id === "goals") {
      return wrap({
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
            {state.goalsStatus.map((g) => (
              <li
                key={g.id}
                data-goal-id={g.id}
                className={`kb-goal kb-goal-has-jar kb-goal-${g.accent} ${draggingGoal === g.id ? "is-dragging" : ""} ${dropTargetGoal === g.id ? "is-goal-drop-target" : ""}`}
              >
                <div className="kb-budget-row">
                  <span className="kb-budget-name">
                    <span
                      role="button"
                      tabIndex={0}
                      draggable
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
                      aria-label={`Edit ${g.name}`}
                      onClick={() => setGoalModal({ mode: "edit", goal: g })}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="kb-delete"
                      aria-label={`Delete ${g.name}`}
                      onClick={() => void onAction({ action: "delete_goal", id: g.id })}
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
                    {g.note && <span>{g.note}</span>}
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
                    />
                    <button
                      type="button"
                      className="kb-chip"
                      disabled={busy || !(Number(customGoal[g.id]) > 0)}
                      onClick={async () => {
                        if (await onAction({ action: "contribute_to_goal", goal: g.id, amount: Number(customGoal[g.id]) })) {
                          setCustomGoal((c) => ({ ...c, [g.id]: "" }));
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
            ))}
            {state.goalsStatus.length === 0 && (
              <li className="kb-empty-goals kb-muted">
                No savings goals yet — mention a goal in chat or click <strong>+ New Goal</strong>.
              </li>
            )}
          </ul>
        ),
      });
    }

    if (id === "notes") {
      return wrap({
        title: "Action Checklist",
        icon: <HeartIcon size={16} color="#C6A8FF" />,
        meta: `${s.completedNotes}/${s.totalNotes} done`,
        body: (
          <div className="kb-notes-wrap">
            <ul className="kb-notes-list">
              {state.notes.map((n) => (
                <li key={n.id} className={`kb-note-item ${n.done ? "is-done" : ""}`}>
                  <label className="kb-note-label">
                    <input
                      type="checkbox"
                      checked={n.done}
                      onChange={() => void onAction({ action: "toggle_note", id: n.id })}
                    />
                    <span>{n.text}</span>
                  </label>
                  <span className="kb-goal-top-right">
                    {n.tag && <span className="kb-note-tag">{n.tag}</span>}
                    <button
                      type="button"
                      className="kb-delete"
                      aria-label={`Delete checklist item ${n.text}`}
                      onClick={() => void onAction({ action: "delete_note", id: n.id })}
                    >
                      ×
                    </button>
                  </span>
                </li>
              ))}
              {state.notes.length === 0 && (
                <li className="kb-empty-goals kb-muted">
                  Add personal finance habits or next steps below, or ask chat to build a checklist for you.
                </li>
              )}
            </ul>
            <form
              className="kb-note-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newNoteText.trim()) return;
                if (await onAction({ action: "add_note", text: newNoteText.trim(), tag: newNoteTag.trim() || undefined })) {
                  setNewNoteText("");
                  setNewNoteTag("");
                }
              }}
            >
              <input
                className="kb-input"
                placeholder="Add a financial step or habit…"
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
              />
              <input
                className="kb-input kb-note-tag-input"
                placeholder="Tag"
                value={newNoteTag}
                onChange={(e) => setNewNoteTag(e.target.value)}
              />
              <button type="submit" className="kb-btn kb-btn-primary kb-btn-xs" disabled={busy || !newNoteText.trim()}>
                + Add
              </button>
            </form>
          </div>
        ),
      });
    }

    return wrap({
      title: "Recent Transactions",
      icon: <BowIcon size={15} />,
      meta: `${state.transactions.length} entries`,
      extraActions: (
        <button
          type="button"
          className="kb-btn kb-btn-primary kb-btn-xs"
          onClick={() => setShowTxModal(true)}
        >
          + Add Entry
        </button>
      ),
      body: (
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
              {state.transactions.map((t) => (
                <tr key={t.id}>
                  <td className="kb-muted">{shortDate(t.date)}</td>
                  <td>{t.description}</td>
                  <td>
                    <span className="kb-tag">{t.category}</span>
                  </td>
                  <td className={`kb-right kb-amount ${t.type === "income" ? "is-income" : ""}`}>
                    {t.type === "income" ? "+" : "−"}
                    {usd(t.amount)}
                  </td>
                  <td className="kb-right">
                    <button
                      type="button"
                      className="kb-delete"
                      aria-label={`Delete ${t.description}`}
                      onClick={() => void onAction({ action: "delete_transaction", id: t.id })}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
              {state.transactions.length === 0 && (
                <tr>
                  <td colSpan={5} className="kb-muted kb-center">
                    No entries logged yet — add one manually or tell chat what you spent.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ),
    });
  };

  return (
    <section className="kb-tracker" aria-label="Custom finance canvas" data-canvas-state="populated">
      <header className="kb-tracker-header">
        <div className="kb-brand">
          <BowIcon size={32} />
          <div>
            <h1>{state.profile.title || "My KittyBudget"}</h1>
            <p>{state.profile.focusSummary || "Your custom Sanrio finance workspace · drag any live card or chat to edit"}</p>
          </div>
        </div>
        <div className="kb-header-actions">
          {chatRunning && (
            <span className="kb-live-pill">
              <span className="kb-live-dot" /> Updating live…
            </span>
          )}
        </div>
      </header>

      {error && <div className="kb-error">{error}</div>}

      <div className="kb-widget-grid" aria-label="Custom builder live cards">
        {widgets.map((cfg) => renderWidget(cfg))}
      </div>

      {goalModal && (
        <GoalModal
          mode={goalModal.mode}
          initial={goalModal.mode === "edit" ? goalModal.goal : undefined}
          busy={busy}
          onClose={() => setGoalModal(null)}
          onSubmit={async (payload) => {
            if (goalModal.mode === "create") {
              if (await onAction({ action: "create_goal", ...payload })) {
                setGoalModal(null);
                toast(`Created savings jar: ${payload.name}`);
              }
            } else {
              if (await onAction({ action: "update_goal", id: goalModal.goal.id, ...payload })) {
                setGoalModal(null);
                toast(`Updated ${payload.name}`);
              }
            }
          }}
        />
      )}

      {budgetModal && (
        <BudgetModal
          mode={budgetModal.mode}
          initial={budgetModal.mode === "edit" ? budgetModal.budget : undefined}
          busy={busy}
          onClose={() => setBudgetModal(null)}
          onSubmit={async (payload) => {
            if (await onAction({ action: "upsert_budget", ...payload })) {
              setBudgetModal(null);
              toast(`Saved budget: ${payload.category}`);
            }
          }}
        />
      )}

      {showTxModal && (
        <TransactionModal
          categories={state.budgets.map((b) => b.category)}
          busy={busy}
          onClose={() => setShowTxModal(false)}
          onSubmit={async (payload) => {
            if (await onAction({ action: "add_transaction", ...payload })) {
              setShowTxModal(false);
              toast(`Added ${payload.type === "income" ? "+" : ""}${usd(payload.amount)} · ${payload.description}`);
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
  initial?: BuilderGoalWithProgress;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: { name: string; target: number; saved: number; accent: GoalAccent; targetDate: string; note: string }) => Promise<void>;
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
    void onSubmit({ name, target: Number(target), saved: saved === "" ? 0 : Number(saved), accent, targetDate, note });
  };

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <form className="kb-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="kb-card-title">
          <h2><HeartIcon size={18} /> {mode === "create" ? "New Savings Goal" : "Edit Savings Goal"}</h2>
          <button type="button" className="kb-delete" onClick={onClose} aria-label="Close">×</button>
        </div>
        <label className="kb-field">
          Goal title
          <input className="kb-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tokyo Trip" required autoFocus />
        </label>
        <div className="kb-field-row">
          <label className="kb-field">
            Target amount ($)
            <input className="kb-input" type="number" min="1" step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} required />
          </label>
          <label className="kb-field">
            Starting saved ($)
            <input className="kb-input" type="number" min="0" step="0.01" value={saved} onChange={(e) => setSaved(e.target.value)} />
          </label>
        </div>
        <div className="kb-field-row">
          <label className="kb-field">
            Target date (optional)
            <input className="kb-input" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </label>
          <label className="kb-field">
            Short note (optional)
            <input className="kb-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
          </label>
        </div>
        <div className="kb-modal-actions">
          <button type="button" className="kb-btn kb-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="kb-btn kb-btn-primary" disabled={busy}>{mode === "create" ? "Create Goal ♡" : "Save Changes ♡"}</button>
        </div>
      </form>
    </div>
  );
}

function BudgetModal({
  mode,
  initial,
  busy,
  onClose,
  onSubmit,
}: {
  mode: "create" | "edit";
  initial?: BuilderBudgetStatus;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: { category: string; limit: number; spent: number }) => Promise<void>;
}) {
  const [category, setCategory] = useState(initial?.category ?? "");
  const [limit, setLimit] = useState(initial ? String(initial.limit) : "");
  const [spent, setSpent] = useState(initial ? String(initial.spent) : "0");
  useEscapeKey(onClose);

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <form
        className="kb-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void onSubmit({ category, limit: Number(limit), spent: spent === "" ? 0 : Number(spent) });
        }}
      >
        <div className="kb-card-title">
          <h2><StarIcon size={18} /> {mode === "create" ? "Add Budget Category" : "Edit Budget Category"}</h2>
          <button type="button" className="kb-delete" onClick={onClose} aria-label="Close">×</button>
        </div>
        <label className="kb-field">
          Category name
          <input className="kb-input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Groceries or Rent" required autoFocus />
        </label>
        <div className="kb-field-row">
          <label className="kb-field">
            Monthly limit ($)
            <input className="kb-input" type="number" min="0" step="0.01" value={limit} onChange={(e) => setLimit(e.target.value)} required />
          </label>
          <label className="kb-field">
            Spent so far ($)
            <input className="kb-input" type="number" min="0" step="0.01" value={spent} onChange={(e) => setSpent(e.target.value)} />
          </label>
        </div>
        <div className="kb-modal-actions">
          <button type="button" className="kb-btn kb-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="kb-btn kb-btn-primary" disabled={busy}>Save Category ♡</button>
        </div>
      </form>
    </div>
  );
}

function TransactionModal({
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
  const [category, setCategory] = useState(categories[0] ?? "General");
  const [type, setType] = useState<"income" | "expense">("expense");
  const [date, setDate] = useState(today);

  return (
    <div className="kb-modal-backdrop" onClick={onClose}>
      <form
        className="kb-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void onSubmit({ description, amount: Number(amount), category, type, date });
        }}
      >
        <div className="kb-card-title">
          <h2><BowIcon size={18} /> Add Entry</h2>
          <button type="button" className="kb-delete" onClick={onClose} aria-label="Close">×</button>
        </div>
        <label className="kb-field">
          Description
          <input className="kb-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Matcha latte" required autoFocus />
        </label>
        <div className="kb-field-row">
          <label className="kb-field">
            Amount ($)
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
            <input className="kb-input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Groceries" />
          </label>
          <label className="kb-field">
            Date
            <input className="kb-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <div className="kb-modal-actions">
          <button type="button" className="kb-btn kb-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="kb-btn kb-btn-primary" disabled={busy}>Save ♡</button>
        </div>
      </form>
    </div>
  );
}
