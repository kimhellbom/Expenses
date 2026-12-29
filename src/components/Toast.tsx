import { useEffect } from "react";

export interface ToastData {
  message: string;
  onUndo: () => void;
}

const TOAST_MS = 6000;

// Transient confirmation with an Undo action, shown just above the tab bar.
export function Toast({ toast, onDismiss }: { toast: ToastData; onDismiss: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);

  return (
    <div className="toast" role="status">
      <span className="toast-msg">{toast.message}</span>
      <button
        type="button"
        className="toast-undo"
        onClick={() => {
          onDismiss();
          toast.onUndo();
        }}
      >
        Undo
      </button>
    </div>
  );
}
