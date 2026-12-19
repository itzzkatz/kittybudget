"use client";

import BuilderCanvas from "@/components/builder-canvas";
import BuilderChat from "@/components/builder-chat";
import { BowIcon } from "@/components/sanrio-icons";
import { useToast } from "@/components/toast";
import type { BuilderCardId, BuilderWorkspaceState } from "@/lib/builder/store";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

type ViewMode = "split" | "canvas" | "chat";

const STORAGE_KEY = "kittybudget.builder.v1";
const WS_ID_STORAGE_KEY = "kittybudget.builder.wsId";

function clampSplit(n: number): number {
  if (!Number.isFinite(n)) return 44;
  return Math.max(25, Math.min(75, Math.round(n * 10) / 10));
}

/** Top-pane height for the stacked layout. Older workspaces saved a side-by-side
 * split ratio (no layoutVersion), so those start at the stacked default. */
function stackedRatioOf(state: BuilderWorkspaceState): number {
  return state.layoutVersion === 2 ? clampSplit(state.layout.splitRatio) : 44;
}

function stackedSwappedOf(state: BuilderWorkspaceState): boolean {
  return state.layoutVersion === 2 ? Boolean(state.layout.swapped) : false;
}

function getOrCreateWorkspaceId(): string {
  if (typeof window === "undefined") return "default";
  const match = document.cookie.match(/(?:^|;\s*)kb_ws_id=([^;]+)/);
  const fromCookie = match ? decodeURIComponent(match[1]) : null;
  const fromStorage = window.localStorage.getItem(WS_ID_STORAGE_KEY);
  const existing = fromCookie || fromStorage;
  const wsId =
    existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)
      ? existing
      : "ws_" + (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "").slice(0, 16) : Math.random().toString(36).slice(2, 18));
  window.localStorage.setItem(WS_ID_STORAGE_KEY, wsId);
  document.cookie = `kb_ws_id=${encodeURIComponent(wsId)}; Path=/; SameSite=Lax; Max-Age=31536000`;
  return wsId;
}

function readLocalSnapshot(): BuilderWorkspaceState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BuilderWorkspaceState;
  } catch {
    return null;
  }
}

function writeLocalSnapshot(state: BuilderWorkspaceState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors.
  }
}

export default function BuilderWorkspaceView() {
  const { toast } = useToast();
  const [wsId, setWsId] = useState<string>("");
  const [state, setState] = useState<BuilderWorkspaceState | null>(null);
  const [view, setView] = useState<ViewMode>("split");
  const [splitRatio, setSplitRatio] = useState<number>(44);
  const [swapped, setSwapped] = useState<boolean>(false);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [chatRunning, setChatRunning] = useState(false);
  const [queuedPrompt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const panesRef = useRef<HTMLElement | null>(null);
  const revisionRef = useRef<number>(-1);
  const wsIdRef = useRef<string>("");

  const applyServerState = useCallback((next: BuilderWorkspaceState, force = false) => {
    if (!force && next.revision === revisionRef.current) return;
    revisionRef.current = next.revision;
    setState(next);
    setSplitRatio(stackedRatioOf(next));
    setSwapped(stackedSwappedOf(next));
    writeLocalSnapshot(next);
  }, []);

  const fetchWorkspace = useCallback(
    async (idOverride?: string, hydrateIfEmpty = false) => {
      const activeId = idOverride || wsIdRef.current;
      if (!activeId) return;
      try {
        const res = await fetch("/api/builder-workspace", {
          cache: "no-store",
          headers: { "x-workspace-id": activeId },
        });
        if (!res.ok) throw new Error(`Could not load workspace (${res.status})`);
        const serverState = (await res.json()) as BuilderWorkspaceState;

        if (hydrateIfEmpty && serverState.revision === 0 && serverState.layout.widgets.length === 0) {
          const local = readLocalSnapshot();
          const localHasData =
            local &&
            (local.revision > 0 ||
              local.layout.widgets.length > 0 ||
              local.goals.length > 0 ||
              local.budgets.length > 0 ||
              local.transactions.length > 0 ||
              local.notes.length > 0);
          if (localHasData && local) {
            const putRes = await fetch("/api/builder-workspace", {
              method: "PUT",
              headers: {
                "Content-Type": "application/json",
                "x-workspace-id": activeId,
              },
              body: JSON.stringify(local),
            });
            if (putRes.ok) {
              const hydrated = (await putRes.json()) as BuilderWorkspaceState;
              applyServerState(hydrated, true);
              setError(null);
              return;
            }
          }
        }

        applyServerState(serverState, revisionRef.current === -1);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [applyServerState],
  );

  // Initialize workspaceId + hydrate on mount
  useEffect(() => {
    const id = getOrCreateWorkspaceId();
    wsIdRef.current = id;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWsId(id);
    const cached = readLocalSnapshot();
    if (cached) {
      applyServerState(cached, true);
    }
    void fetchWorkspace(id, true);
  }, [applyServerState, fetchWorkspace]);

  // Live polling: fast while chat is streaming tools, gentle when idle
  useEffect(() => {
    if (!wsId) return;
    const intervalMs = chatRunning ? 1000 : 4000;
    const timer = window.setInterval(() => void fetchWorkspace(wsId, false), intervalMs);
    return () => window.clearInterval(timer);
  }, [wsId, chatRunning, fetchWorkspace]);

  const postAction = useCallback(
    async (body: Record<string, unknown>) => {
      const activeId = wsIdRef.current;
      if (!activeId) return false;
      setBusy(true);
      try {
        const res = await fetch("/api/builder-workspace", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-workspace-id": activeId,
          },
          body: JSON.stringify(body),
        });
        const json = (await res.json()) as BuilderWorkspaceState & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "Action failed");
        applyServerState(json, true);
        setError(null);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyServerState],
  );

  const onReplyDone = useCallback(() => {
    void fetchWorkspace(wsIdRef.current, false);
  }, [fetchWorkspace]);

  const onQueuedPromptConsumed = useCallback(() => {}, []);

  const toggleSwap = useCallback(() => {
    const next = !swapped;
    setSwapped(next);
    void postAction({ action: "configure_layout", swapped: next });
  }, [swapped, postAction]);

  const clearCanvas = useCallback(async () => {
    const ok = await postAction({ action: "clear_workspace" });
    if (ok) toast("Canvas cleared", "info");
  }, [postAction, toast]);

  const onSplitterPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDraggingSplit(true);
      let latest = splitRatio;
      const updateFromClientY = (clientY: number) => {
        const container = panesRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        if (rect.height <= 0) return;
        latest = clampSplit(((clientY - rect.top) / rect.height) * 100);
        setSplitRatio(latest);
      };
      const onMove = (ev: globalThis.PointerEvent) => updateFromClientY(ev.clientY);
      const onUp = () => {
        setIsDraggingSplit(false);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        void postAction({ action: "configure_layout", splitRatio: latest });
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [splitRatio, postAction],
  );

  const onSplitterKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      let next: number | null = null;
      if (e.key === "ArrowUp") next = clampSplit(splitRatio - 2);
      else if (e.key === "ArrowDown") next = clampSplit(splitRatio + 2);
      else if (e.key === "Home") next = 25;
      else if (e.key === "End") next = 75;
      if (next !== null) {
        e.preventDefault();
        setSplitRatio(next);
        void postAction({ action: "configure_layout", splitRatio: next });
      }
    },
    [splitRatio, postAction],
  );

  const onReorderWidgets = useCallback(
    (order: BuilderCardId[]) => {
      if (state) {
        const byId = new Map(state.layout.widgets.map((w) => [w.id, w]));
        const nextWidgets = order.map((id) => byId.get(id)!).filter(Boolean);
        setState({ ...state, layout: { ...state.layout, widgets: nextWidgets } });
      }
      void postAction({ action: "configure_layout", order });
    },
    [state, postAction],
  );

  const onToggleWidgetSpan = useCallback(
    (id: BuilderCardId) => {
      const current = state?.layout.widgets.find((w) => w.id === id);
      const nextSpan: 1 | 2 = current?.span === 2 ? 1 : 2;
      void postAction({ action: "configure_layout", spans: { [id]: nextSpan } });
    },
    [state, postAction],
  );

  const onToggleWidgetCollapse = useCallback(
    (id: BuilderCardId) => {
      const current = state?.layout.widgets.find((w) => w.id === id);
      const nextCollapsed = !current?.collapsed;
      void postAction({ action: "configure_layout", collapsed: { [id]: nextCollapsed } });
    },
    [state, postAction],
  );

  // splitRatio is the TOP pane's height. Default: chat on top, canvas below.
  const topBasis = splitRatio;
  const bottomBasis = 100 - splitRatio;
  const chatBasis = swapped ? bottomBasis : topBasis;
  const canvasBasis = swapped ? topBasis : bottomBasis;

  return (
    <div
      className={`kb-app kb-view-${view === "canvas" ? "tracker" : view} ${swapped ? "kb-swapped" : ""} ${isDraggingSplit ? "kb-is-resizing" : ""}`}
      data-swapped={swapped ? "true" : "false"}
      data-split-ratio={Math.round(splitRatio)}
    >
      <nav className="kb-viewbar" aria-label="Studio workspace controls">
        <div className="kb-viewbar-left">
          <span className="kb-viewbar-brand">
            <BowIcon size={18} /> KittyBudget
          </span>
          <div className="kb-mode-nav" role="navigation" aria-label="Workspace mode">
            <Link href="/build" className="kb-mode-pill is-active" aria-current="page">
              Blank Canvas
            </Link>
            <Link href="/" className="kb-mode-pill">
              Demo View
            </Link>
          </div>
        </div>
        <div className="kb-viewbar-controls">
          <div className="kb-tabs" role="tablist" aria-label="View mode">
            {(
              [
                ["split", "Stacked"],
                ["canvas", "Canvas"],
                ["chat", "Chat"],
              ] as [ViewMode, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                className={`kb-tab ${view === v ? "is-active" : ""}`}
                onClick={() => setView(v)}
              >
                {label}
              </button>
            ))}
          </div>
          {view === "split" && (
            <button
              type="button"
              className="kb-bar-btn"
              onClick={toggleSwap}
              title="Swap Chat and Canvas top/bottom"
              aria-label="Swap panes"
            >
              ⇄ Swap panes
            </button>
          )}
          <button
            type="button"
            className="kb-bar-btn"
            onClick={clearCanvas}
            disabled={busy || !state || state.layout.widgets.length === 0}
            title="Clear canvas back to a blank slate"
            aria-label="Clear canvas"
          >
            ✦ Clear canvas
          </button>
        </div>
      </nav>
      <main className="kb-panes" ref={panesRef}>
        <div
          className="kb-pane kb-pane-tracker"
          style={
            view === "split"
              ? { order: swapped ? 1 : 3, flexBasis: `calc(${canvasBasis}% - 5px)` }
              : undefined
          }
        >
          <BuilderCanvas
            state={state}
            busy={busy}
            error={error}
            chatRunning={chatRunning}
            onAction={postAction}
            onReorderWidgets={onReorderWidgets}
            onToggleWidgetSpan={onToggleWidgetSpan}
            onToggleWidgetCollapse={onToggleWidgetCollapse}
          />
        </div>
        {view === "split" && (
          <div
            className={`kb-splitter ${isDraggingSplit ? "is-dragging" : ""}`}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize chat and canvas panes"
            aria-valuemin={25}
            aria-valuemax={75}
            aria-valuenow={Math.round(splitRatio)}
            tabIndex={0}
            onPointerDown={onSplitterPointerDown}
            onKeyDown={onSplitterKeyDown}
            title="Drag up or down to resize Chat and Canvas panes"
          >
            <span className="kb-splitter-pill" aria-hidden="true" />
          </div>
        )}
        <div
          className="kb-pane kb-pane-chat"
          style={
            view === "split"
              ? { order: swapped ? 3 : 1, flexBasis: `calc(${chatBasis}% - 5px)` }
              : undefined
          }
        >
          <BuilderChat
            workspaceId={wsId || "default"}
            onRunningChange={setChatRunning}
            onReplyDone={onReplyDone}
            queuedPrompt={queuedPrompt}
            onQueuedPromptConsumed={onQueuedPromptConsumed}
          />
        </div>
      </main>
    </div>
  );
}
