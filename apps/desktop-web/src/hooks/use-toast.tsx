import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, Info, X } from "lucide-react";
import { cn } from "../lib/utils";

export type ToastTone = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (input: { title: string; description?: string; tone?: ToastTone }) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const toneStyle: Record<ToastTone, { icon: ReactNode; accent: string }> = {
  success: { icon: <Check size={14} strokeWidth={2.4} />, accent: "text-success bg-success/10 border-success/25" },
  error: { icon: <X size={14} strokeWidth={2.4} />, accent: "text-danger bg-danger/10 border-danger/25" },
  warning: {
    icon: <AlertTriangle size={14} strokeWidth={2.2} />,
    accent: "text-warning bg-warning/10 border-warning/25",
  },
  info: { icon: <Info size={14} strokeWidth={2.2} />, accent: "text-info bg-info/10 border-info/25" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: { title: string; description?: string; tone?: ToastTone }) => {
      const id = ++counter.current;
      const item: ToastItem = {
        id,
        title: input.title,
        description: input.description,
        tone: input.tone ?? "info",
      };
      setToasts((current) => [...current.slice(-3), item]);
      window.setTimeout(() => dismiss(id), input.tone === "error" ? 8000 : 4800);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (title, description) => toast({ title, description, tone: "success" }),
      error: (title, description) => toast({ title, description, tone: "error" }),
      info: (title, description) => toast({ title, description, tone: "info" }),
      warning: (title, description) => toast({ title, description, tone: "warning" }),
    }),
    [toast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div
          className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2"
          aria-live="polite"
          aria-atomic="false"
        >
          {toasts.map((item) => {
            const tone = toneStyle[item.tone];
            return (
              <div
                key={item.id}
                className="pointer-events-auto flex items-start gap-3 rounded-[12px] border border-border bg-elevated/95 p-3.5 shadow-pop backdrop-blur-sm animate-slide-in"
              >
                <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", tone.accent)}>
                  {tone.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium leading-5 text-ink">{item.title}</p>
                  {item.description ? (
                    <p className="mt-0.5 break-words text-[12px] leading-[1.5] text-muted">{item.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(item.id)}
                  className="rounded p-1 text-faint transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
