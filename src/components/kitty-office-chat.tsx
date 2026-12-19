"use client";

import "@openuidev/react-ui/index.css";
import { usePersistedModel } from "@/hooks/use-persisted-model";
import { MODEL_OPTIONS } from "@/lib/models";
import {
  mountKittyOffice,
  type KittyOfficeHandle,
  type OfficeMoodState,
  type OfficeRadioState,
} from "@/lib/office/create-office";
import {
  sanrioDark,
  sanrioIntelligentDark,
  sanrioIntelligentLight,
  sanrioLight,
} from "@/lib/sanrio-theme";
import { library, ThemeProvider as IntelligentThemeProvider } from "@openuidev/intelligent-ui-library";
import {
  ChatProvider,
  useThread,
  useThreadList,
  type Message,
} from "@openuidev/react-headless";
import { Renderer } from "@openuidev/react-lang";
import {
  fetchLLM,
  langGraphAdapter,
  langGraphMessageFormat,
  ModelSwitcher,
  ThemeProvider as UiThemeProvider,
  useOpenuiCloudStorage,
  useThemeModePreference,
} from "@openuidev/react-ui";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

export interface KittyOfficeChatProps {
  endpoint: string;
  bodyExtra?: Record<string, unknown>;
  brandSubtitle: string;
  welcomeTitle: string;
  welcomeDescription: string;
  placeholder: string;
  toolRunningLabel: string;
  onRunningChange?: (running: boolean) => void;
  onReplyDone?: () => void;
  queuedPrompt?: string | null;
  onQueuedPromptConsumed?: () => void;
}

function extractMessageText(message: Message): string {
  const raw = (message as { content?: unknown }).content;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function OfficeChatInterior({
  brandSubtitle,
  welcomeTitle,
  welcomeDescription,
  placeholder,
  toolRunningLabel,
  selectedModel,
  onSelectModel,
  onRunningChange,
  onReplyDone,
  queuedPrompt,
  onQueuedPromptConsumed,
}: {
  brandSubtitle: string;
  welcomeTitle: string;
  welcomeDescription: string;
  placeholder: string;
  toolRunningLabel: string;
  selectedModel: string;
  onSelectModel: (model: string) => void;
  onRunningChange?: (running: boolean) => void;
  onReplyDone?: () => void;
  queuedPrompt?: string | null;
  onQueuedPromptConsumed?: () => void;
}) {
  const messages = useThread((s) => s.messages);
  const isRunning = useThread((s) => s.isRunning);
  const threadError = useThread((s) => s.threadError);
  const executingToolCallIds = useThread((s) => s.executingToolCallIds);
  const processMessage = useThread((s) => s.processMessage);
  const cancelMessage = useThread((s) => s.cancelMessage);
  const switchToNewThread = useThreadList((s) => s.switchToNewThread);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const officeRef = useRef<KittyOfficeHandle | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const happyTimerRef = useRef<number | null>(null);
  const wasRunningRef = useRef(false);
  const prevExecutingCountRef = useRef(0);

  const [inputText, setInputText] = useState("");
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [objectToast, setObjectToast] = useState<string | null>(null);
  const [radioState, setRadioState] = useState<OfficeRadioState>({
    playing: false,
    volumeIndex: 2,
    volumeLevel: 0.6,
    volumePercent: 60,
  });
  const [justFinished, setJustFinished] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = stageRef.current;
    if (!canvas || !container) return;

    let handle: KittyOfficeHandle | null = null;
    try {
      handle = mountKittyOffice({
        canvas,
        container,
        initialPanelOffset: 3.3,
        onObjectClick: ({ line }) => {
          setObjectToast(line);
          if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
          toastTimerRef.current = window.setTimeout(() => setObjectToast(null), 5000);
        },
        onRadioChange: (next) => {
          setRadioState(next);
        },
      });
      officeRef.current = handle;
      const initialRadio = handle.getRadioState();
      queueMicrotask(() => {
        setRadioState(initialRadio);
        setWebglError(null);
      });
    } catch (err) {
      console.error("Kitty Office 3D scene could not initialize:", err);
      queueMicrotask(() => setWebglError("3D office view needs WebGL — chat is still live!"));
    }

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (happyTimerRef.current) window.clearTimeout(happyTimerRef.current);
      handle?.destroy();
      officeRef.current = null;
    };
  }, []);

  useEffect(() => {
    officeRef.current?.setPanelOffset(panelCollapsed ? 0 : 3.3);
    officeRef.current?.setChatPanelOpen(!panelCollapsed);
  }, [panelCollapsed]);

  const visibleMessages = useMemo(
    () => messages.filter((m) => m.role === "user" || m.role === "assistant"),
    [messages],
  );

  const lastMessage = visibleMessages.at(-1);
  const lastAssistantText =
    lastMessage?.role === "assistant" ? extractMessageText(lastMessage).trim() : "";

  useEffect(() => {
    onRunningChange?.(isRunning);

    const execCount = executingToolCallIds.size;
    if (prevExecutingCountRef.current > 0 && execCount < prevExecutingCountRef.current) {
      onReplyDone?.();
      officeRef.current?.triggerReaction("stamp");
    }
    prevExecutingCountRef.current = execCount;

    if (isRunning) {
      if (happyTimerRef.current) {
        window.clearTimeout(happyTimerRef.current);
        happyTimerRef.current = null;
      }
      if (execCount > 0 || !lastAssistantText) {
        officeRef.current?.setState("thinking");
      } else {
        officeRef.current?.setState("talking");
      }
    } else if (wasRunningRef.current) {
      onReplyDone?.();
      officeRef.current?.setState("happy");
      if (happyTimerRef.current) window.clearTimeout(happyTimerRef.current);
      const startHappy = window.setTimeout(() => setJustFinished(true), 0);
      happyTimerRef.current = window.setTimeout(() => {
        window.clearTimeout(startHappy);
        officeRef.current?.setState("idle");
        setJustFinished(false);
      }, 2400);
    }

    wasRunningRef.current = isRunning;
  }, [isRunning, executingToolCallIds.size, lastAssistantText, onRunningChange, onReplyDone]);

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    // Keep the welcome screen pinned to the top while there is no conversation yet.
    if (visibleMessages.length === 0) {
      el.scrollTop = 0;
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.clientHeight - el.scrollTop;
    if (distanceFromBottom < 180 || isRunning) {
      el.scrollTo({ top: el.scrollHeight, behavior: isRunning ? "auto" : "smooth" });
    }
  }, [visibleMessages.length, lastAssistantText, isRunning, executingToolCallIds.size]);


  const officeStatus: { mood: OfficeMoodState; label: string } = isRunning
    ? executingToolCallIds.size > 0
      ? { mood: "thinking", label: "Updating workspace…" }
      : !lastAssistantText
        ? { mood: "thinking", label: "Thinking…" }
        : { mood: "talking", label: "Replying…" }
    : justFinished
      ? { mood: "happy", label: "Done! ♡" }
      : { mood: "idle", label: "On the clock" };

  const sendPrompt = useCallback(
    (prompt: string) => {
      const clean = prompt.trim();
      if (!clean || isRunning) return;
      setPanelCollapsed(false);
      officeRef.current?.triggerReaction("nod");
      void processMessage({ role: "user", content: clean });
    },
    [isRunning, processMessage],
  );

  useEffect(() => {
    if (!queuedPrompt || isRunning) return;
    const text = queuedPrompt.trim();
    onQueuedPromptConsumed?.();
    if (!text) return;
    officeRef.current?.triggerReaction("nod");
    void processMessage({ role: "user", content: text });
  }, [queuedPrompt, isRunning, onQueuedPromptConsumed, processMessage]);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      const text = inputText.trim();
      if (!text) {
        inputRef.current?.focus();
        return;
      }
      setInputText("");
      sendPrompt(text);
    },
    [inputText, sendPrompt],
  );

  const handleOpenUiAction = useCallback(
    (event: unknown) => {
      if (!event || typeof event !== "object") return;
      const ev = event as {
        type?: string;
        params?: Record<string, unknown>;
        humanFriendlyMessage?: string;
      };
      if (ev.type === "open_url" && typeof ev.params?.url === "string") {
        window.open(ev.params.url, "_blank", "noopener,noreferrer");
        return;
      }
      const nextMsg =
        (typeof ev.humanFriendlyMessage === "string" && ev.humanFriendlyMessage) ||
        (typeof ev.params?.message === "string" && ev.params.message) ||
        "";
      if (nextMsg) sendPrompt(nextMsg);
    },
    [sendPrompt],
  );

  const handleToggleRadio = useCallback(() => {
    void officeRef.current?.toggleRadio();
  }, []);

  const handleCycleVolume = useCallback(() => {
    officeRef.current?.cycleRadioVolume();
  }, []);

  const handleNewChat = useCallback(() => {
    switchToNewThread();
    officeRef.current?.triggerReaction("wave");
  }, [switchToNewThread]);

  return (
    <div
      ref={stageRef}
      className={"kb-office-stage" + (panelCollapsed ? " kb-office-panel-collapsed" : "")}
      data-testid="kitty-office-stage"
    >
      <canvas
        ref={canvasRef}
        className="kb-office-canvas"
        data-testid="kitty-office-canvas"
        aria-label="Interactive Three.js Hello Kitty office diorama with a working desk radio"
      />

      {webglError && (
        <div className="kb-office-webgl-fallback" role="status">
          {webglError}
        </div>
      )}

      <div className="kb-office-hud">
        <div className="kb-office-brand-pill">
          <svg className="kb-office-bow" viewBox="0 0 44 28" aria-hidden="true">
            <path d="M21 14C15 6 5 4 3 9c-2 5 4 11 12 8l6-3Z" fill="#e3483e" />
            <path d="M23 14c6-8 16-10 18-5 2 5-4 11-12 8l-6-3Z" fill="#e3483e" />
            <circle cx="22" cy="14" r="5.2" fill="#b82d2a" />
          </svg>
          <div className="kb-office-brand-copy">
            <span className="kb-office-brand-name">Office Kitty</span>
            <span className="kb-office-brand-sub">{brandSubtitle}</span>
          </div>
          <span
            className={"kb-office-status-badge kb-office-status-" + officeStatus.mood}
            data-testid="office-status"
            role="status"
          >
            <span className="kb-office-status-dot" aria-hidden="true" />
            {officeStatus.label}
          </span>
        </div>

        <div className="kb-office-radio-pill" role="group" aria-label="Desk radio controls">
          <button
            type="button"
            className={"kb-office-radio-btn" + (radioState.playing ? " is-playing" : "")}
            data-testid="office-radio-toggle"
            aria-pressed={radioState.playing}
            onClick={handleToggleRadio}
            title={radioState.playing ? "Pause desk radio" : "Play desk radio (lo-fi synth + rain)"}
          >
            <span className="kb-office-radio-icon" aria-hidden="true">
              {radioState.playing ? "❚❚" : "▶"}
            </span>
            <span>{radioState.playing ? "Radio On" : "Desk Radio"}</span>
            {radioState.playing && (
              <span className="kb-office-eq" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </button>
          <button
            type="button"
            className="kb-office-radio-vol"
            data-testid="office-radio-volume"
            onClick={handleCycleVolume}
            title={"Radio volume " + radioState.volumePercent + "% — click to cycle"}
            aria-label={"Desk radio volume " + radioState.volumePercent + " percent"}
          >
            {[0, 1, 2, 3, 4].map((idx) => (
              <span
                key={idx}
                className={"kb-office-vol-pip" + (idx <= radioState.volumeIndex ? " is-on" : "")}
              />
            ))}
          </button>
        </div>
      </div>

      {objectToast && (
        <div className="kb-office-toast" role="status" data-testid="office-object-toast">
          <span className="kb-office-toast-tag">Kitty</span>
          <span>{objectToast}</span>
        </div>
      )}

      {panelCollapsed ? (
        <button
          type="button"
          className="kb-office-reopen-btn"
          data-testid="office-chat-toggle"
          onClick={() => setPanelCollapsed(false)}
        >
          <span>Open Kitty Chat</span>
        </button>
      ) : (
        <section
          className="kb-office-chat-panel"
          aria-label="OpenUI Kitty Chat"
          data-testid="office-chat-panel"
        >
          <header className="kb-office-chat-header">
            <div className="kb-office-model-wrap">
              <ModelSwitcher
                models={MODEL_OPTIONS}
                value={selectedModel}
                onValueChange={onSelectModel}
              />
            </div>
            <div className="kb-office-chat-actions">
              {visibleMessages.length > 0 && (
                <button
                  type="button"
                  className="kb-office-icon-btn"
                  onClick={handleNewChat}
                  title="Start a new chat thread"
                >
                  New
                </button>
              )}
              <button
                type="button"
                className="kb-office-icon-btn"
                data-testid="office-chat-toggle"
                onClick={() => setPanelCollapsed(true)}
                title="Hide chat to view the full 3D office"
              >
                Hide
              </button>
            </div>
          </header>

          <div
            ref={messagesScrollRef}
            className="kb-office-messages"
            data-testid="office-chat-messages"
          >
            {visibleMessages.length === 0 ? (
              <div className="kb-office-welcome">
                <div className="kb-office-welcome-title">{welcomeTitle}</div>
                <p className="kb-office-welcome-desc">{welcomeDescription}</p>
              </div>
            ) : (
              <>
                {visibleMessages.map((msg, idx) => {
                  const text = extractMessageText(msg);
                  const isLast = idx === visibleMessages.length - 1;
                  if (msg.role === "user") {
                    return (
                      <div key={msg.id} className="kb-office-msg kb-office-msg-user">
                        <div className="kb-office-user-bubble">{text}</div>
                      </div>
                    );
                  }
                  const toolCalls = (msg as { toolCalls?: unknown[] }).toolCalls;
                  if (Array.isArray(toolCalls) && toolCalls.length > 0) return null;
                  if (!text.trim()) return null;
                  return (
                    <div
                      key={msg.id}
                      className="kb-office-msg kb-office-msg-assistant"
                      data-testid="openui-assistant-reply"
                    >
                      <Renderer
                        library={library}
                        response={text}
                        isStreaming={isLast && isRunning}
                        onAction={handleOpenUiAction}
                      />
                    </div>
                  );
                })}
                {isRunning && (!lastAssistantText || executingToolCallIds.size > 0) && (
                  <div className="kb-office-thinking-pill" role="status">
                    <span className="kb-office-thinking-dot" aria-hidden="true" />
                    <span>
                      {executingToolCallIds.size > 0
                        ? toolRunningLabel
                        : "Kitty is composing an OpenUI reply…"}
                    </span>
                  </div>
                )}
              </>
            )}

            {threadError && (
              <div className="kb-office-error" role="alert">
                {threadError.message || "Something went wrong talking to KittyBudget."}
              </div>
            )}
          </div>

          <form className="kb-office-composer" onSubmit={handleSubmit} autoComplete="off">
            <input
              ref={inputRef}
              type="text"
              className="kb-office-input"
              data-testid="office-chat-input"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={placeholder}
              disabled={isRunning}
              aria-label={placeholder}
            />
            {isRunning ? (
              <button
                type="button"
                className="kb-office-send-btn kb-office-stop-btn"
                onClick={cancelMessage}
                aria-label="Stop generating"
              >
                ■
              </button>
            ) : (
              <button
                type="submit"
                className="kb-office-send-btn"
                data-testid="office-chat-send"
                disabled={!inputText.trim()}
                aria-label="Send message"
              >
                ↑
              </button>
            )}
          </form>
        </section>
      )}
    </div>
  );
}

export default function KittyOfficeChat({
  endpoint,
  bodyExtra,
  brandSubtitle,
  welcomeTitle,
  welcomeDescription,
  placeholder,
  toolRunningLabel,
  onRunningChange,
  onReplyDone,
  queuedPrompt,
  onQueuedPromptConsumed,
}: KittyOfficeChatProps) {
  const { mode } = useThemeModePreference();
  const [selectedModel, setSelectedModel] = usePersistedModel();

  const body = useMemo(
    () => ({ model: selectedModel, ...(bodyExtra ?? {}) }),
    [selectedModel, bodyExtra],
  );

  const llm = useMemo(
    () =>
      fetchLLM({
        url: endpoint,
        streamAdapter: langGraphAdapter(),
        messageFormat: langGraphMessageFormat,
        body,
      }),
    [endpoint, body],
  );

  const storage = useOpenuiCloudStorage({
    token: "/api/frontend-token",
    apiBaseUrl: "https://api.thesys.dev",
    features: { artifact: false },
  });

  return (
    <IntelligentThemeProvider
      mode={mode}
      lightTheme={sanrioIntelligentLight}
      darkTheme={sanrioIntelligentDark}
    >
      <UiThemeProvider mode={mode} theme={sanrioLight} darkTheme={sanrioDark}>
        <ChatProvider storage={storage} llm={llm}>
          <OfficeChatInterior
            brandSubtitle={brandSubtitle}
            welcomeTitle={welcomeTitle}
            welcomeDescription={welcomeDescription}
            placeholder={placeholder}
            toolRunningLabel={toolRunningLabel}
            selectedModel={selectedModel}
            onSelectModel={setSelectedModel}
            onRunningChange={onRunningChange}
            onReplyDone={onReplyDone}
            queuedPrompt={queuedPrompt}
            onQueuedPromptConsumed={onQueuedPromptConsumed}
          />
        </ChatProvider>
      </UiThemeProvider>
    </IntelligentThemeProvider>
  );
}