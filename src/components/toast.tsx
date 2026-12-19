"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastTone = "success" | "info" | "error";

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = `kb-toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = setTimeout(() => {
        dismiss(id);
      }, 3200);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {items.length > 0 && (
        <div
          className="kb-toast-viewport"
          role="region"
          aria-label="Notifications"
          aria-live="polite"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="status"
              data-testid="kb-toast"
              className={`kb-toast kb-toast-${item.tone}`}
              onClick={() => dismiss(item.id)}
              title="Click to dismiss"
            >
              <span className="kb-toast-icon" aria-hidden="true">
                {item.tone === "success" ? "✓" : item.tone === "error" ? "!" : "✦"}
              </span>
              <span className="kb-toast-msg">{item.message}</span>
            </button>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
