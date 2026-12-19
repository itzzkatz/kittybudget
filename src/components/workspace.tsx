"use client";

import CloudChat from "@/components/cloud-chat";
import FinanceTracker from "@/components/finance-tracker";
import { BowIcon } from "@/components/sanrio-icons";
import { useToast } from "@/components/toast";
import {
  DEFAULT_LAYOUT,
  clampSplit,
  goalCardId,
  isGoalCardId,
  loadLayout,
  saveLayout,
  type ViewMode,
  type WidgetId,
  type WorkspaceLayout,
} from "@/lib/layout-prefs";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export default function Workspace() {
  const { toast } = useToast();
  const [layout, setLayout] = useState<WorkspaceLayout>(DEFAULT_LAYOUT);
  const [hydrated, setHydrated] = useState(false);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const panesRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLayout(loadLayout());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveLayout(layout);
  }, [layout, hydrated]);

  const onReplyDone = useCallback(() => setRefreshKey((k) => k + 1), []);

  const setView = useCallback((view: ViewMode) => {
    setLayout((prev) => ({ ...prev, view }));
  }, []);

  const toggleSwap = useCallback(() => {
    setLayout((prev) => ({ ...prev, swapped: !prev.swapped }));
  }, []);

  const resetLayout = useCallback(() => {
    setLayout(DEFAULT_LAYOUT);
    saveLayout(DEFAULT_LAYOUT);
    toast("Layout restored to default", "info");
  }, [toast]);

  const onReorderWidgets = useCallback((widgetOrder: WidgetId[]) => {
    setLayout((prev) => ({ ...prev, widgetOrder }));
  }, []);

  const onToggleWidgetSpan = useCallback((id: WidgetId) => {
    setLayout((prev) => ({
      ...prev,
      widgetSpans: {
        ...prev.widgetSpans,
        [id]: prev.widgetSpans[id] === 2 ? 1 : 2,
      },
    }));
  }, []);

  const onRemoveWidget = useCallback((id: WidgetId) => {
    setLayout((prev) => ({
      ...prev,
      widgetOrder: prev.widgetOrder.filter((w) => w !== id),
    }));
  }, []);

  // Demo View: goals that appear after this browser first loaded the dashboard
  // (created with + New Goal or by Office Kitty) each get their own Savings Jar live card.
  const onGoalsLoaded = useCallback((goalIds: string[]) => {
    if (!hydrated) return;
    setLayout((prev) => {
      const existing = new Set(goalIds);
      const order = prev.widgetOrder.filter((id) => !isGoalCardId(id) || existing.has(id.slice(5)));
      let known = prev.knownGoalIds;
      const additions: WidgetId[] = [];
      if (known === undefined) {
        known = [...goalIds];
      } else {
        const knownSet = new Set(known);
        for (const gid of goalIds) {
          const card = goalCardId(gid);
          if (!knownSet.has(gid) && !order.includes(card)) additions.push(card);
        }
        known = Array.from(new Set([...known.filter((id) => existing.has(id)), ...goalIds]));
      }
      const nextOrder = [...order, ...additions];
      const sameOrder = nextOrder.length === prev.widgetOrder.length && nextOrder.every((id, i) => id === prev.widgetOrder[i]);
      const sameKnown =
        prev.knownGoalIds !== undefined &&
        prev.knownGoalIds.length === known.length &&
        prev.knownGoalIds.every((id, i) => id === known![i]);
      if (sameOrder && sameKnown) return prev;
      return { ...prev, widgetOrder: nextOrder, knownGoalIds: known };
    });
  }, [hydrated]);

  const onToggleWidgetCollapse = useCallback((id: WidgetId) => {
    setLayout((prev) => ({
      ...prev,
      widgetCollapsed: {
        ...prev.widgetCollapsed,
        [id]: !prev.widgetCollapsed[id],
      },
    }));
  }, []);

  const onSplitterPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingSplit(true);
    const updateFromClientY = (clientY: number) => {
      const container = panesRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;
      const pct = clampSplit(((clientY - rect.top) / rect.height) * 100);
      setLayout((prev) => ({ ...prev, splitRatio: pct }));
    };
    const onMove = (ev: globalThis.PointerEvent) => updateFromClientY(ev.clientY);
    const onUp = () => {
      setIsDraggingSplit(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  const onSplitterKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setLayout((prev) => ({ ...prev, splitRatio: clampSplit(prev.splitRatio - 2) }));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setLayout((prev) => ({ ...prev, splitRatio: clampSplit(prev.splitRatio + 2) }));
    } else if (e.key === "Home") {
      e.preventDefault();
      setLayout((prev) => ({ ...prev, splitRatio: 25 }));
    } else if (e.key === "End") {
      e.preventDefault();
      setLayout((prev) => ({ ...prev, splitRatio: 75 }));
    }
  }, []);

  // splitRatio is the TOP pane's height. Default: chat on top, tracker below.
  const topBasis = layout.splitRatio;
  const bottomBasis = 100 - layout.splitRatio;
  const chatBasis = layout.swapped ? bottomBasis : topBasis;
  const trackerBasis = layout.swapped ? topBasis : bottomBasis;

  return (
    <div
      className={`kb-app kb-view-${layout.view} ${layout.swapped ? "kb-swapped" : ""} ${isDraggingSplit ? "kb-is-resizing" : ""}`}
      data-swapped={layout.swapped ? "true" : "false"}
      data-split-ratio={Math.round(layout.splitRatio)}
    >
      <nav className="kb-viewbar" aria-label="Workspace controls">
        <div className="kb-viewbar-left">
          <span className="kb-viewbar-brand">
            <BowIcon size={18} /> KittyBudget
          </span>
          <div className="kb-mode-nav" role="navigation" aria-label="Workspace mode">
            <Link href="/build" className="kb-mode-pill">
              Blank Canvas
            </Link>
            <Link href="/" className="kb-mode-pill is-active" aria-current="page">
              Demo View
            </Link>
          </div>
        </div>
        <div className="kb-viewbar-controls">
          <div className="kb-tabs" role="tablist" aria-label="View mode">
            {(
              [
                ["split", "Stacked"],
                ["tracker", "Tracker"],
                ["chat", "Chat"],
              ] as [ViewMode, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={layout.view === v}
                className={`kb-tab ${layout.view === v ? "is-active" : ""}`}
                onClick={() => setView(v)}
              >
                {label}
              </button>
            ))}
          </div>
          {layout.view === "split" && (
            <button
              type="button"
              className="kb-bar-btn"
              onClick={toggleSwap}
              title="Swap Chat and Tracker top/bottom"
              aria-label="Swap panes"
            >
              ⇄ Swap panes
            </button>
          )}
          <button
            type="button"
            className="kb-bar-btn"
            onClick={resetLayout}
            title="Restore default live card order, sizes, and split"
            aria-label="Reset layout"
          >
            ↺ Reset layout
          </button>
        </div>
      </nav>
      <main className="kb-panes" ref={panesRef}>
        <div
          className="kb-pane kb-pane-tracker"
          style={
            layout.view === "split"
              ? { order: layout.swapped ? 1 : 3, flexBasis: `calc(${trackerBasis}% - 5px)` }
              : undefined
          }
        >
          <FinanceTracker
            refreshKey={refreshKey}
            widgetOrder={layout.widgetOrder}
            widgetSpans={layout.widgetSpans}
            widgetCollapsed={layout.widgetCollapsed}
            onReorderWidgets={onReorderWidgets}
            onToggleWidgetSpan={onToggleWidgetSpan}
            onToggleWidgetCollapse={onToggleWidgetCollapse}
            onRemoveWidget={onRemoveWidget}
            onGoalsLoaded={onGoalsLoaded}
          />
        </div>
        {layout.view === "split" && (
          <div
            className={`kb-splitter ${isDraggingSplit ? "is-dragging" : ""}`}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize chat and tracker panes"
            aria-valuemin={25}
            aria-valuemax={75}
            aria-valuenow={Math.round(layout.splitRatio)}
            tabIndex={0}
            onPointerDown={onSplitterPointerDown}
            onKeyDown={onSplitterKeyDown}
            title="Drag up or down to resize Chat and Tracker panes"
          >
            <span className="kb-splitter-pill" aria-hidden="true" />
          </div>
        )}
        <div
          className="kb-pane kb-pane-chat"
          style={
            layout.view === "split"
              ? { order: layout.swapped ? 3 : 1, flexBasis: `calc(${chatBasis}% - 5px)` }
              : undefined
          }
        >
          <CloudChat onReplyDone={onReplyDone} />
        </div>
      </main>
    </div>
  );
}
