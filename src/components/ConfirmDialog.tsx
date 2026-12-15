"use client";
import { useEffect, useRef } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";

/**
 * The app's own "Are you sure?" box, used instead of the browser's pop-up.
 * Uses <dialog> so it sits above everything, traps focus and closes with Escape.
 */
export function ConfirmDialog({
  open, message, confirmLabel, danger, onConfirm, onCancel,
}: {
  open: boolean;
  message: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);
  const okBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // safer default for destructive actions: Enter shouldn't delete by accident
      (danger ? cancelBtn : okBtn).current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open, danger]);

  // split "Delete this week? It can't be undone." into a heading and the rest
  const [head, ...rest] = message.split(/(?<=\?)\s+/);
  const body = rest.join(" ");

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
      onClick={(e) => { if (e.target === ref.current) onCancel(); }}
      className="m-auto w-[min(92vw,420px)] rounded-2xl border border-line bg-white p-0 text-ink shadow-[0_24px_60px_-20px_rgba(15,35,56,0.45)] backdrop:bg-[#0f2338]/45 backdrop:backdrop-blur-[2px]"
      aria-labelledby="confirm-title"
    >
      <div className="flex gap-3.5 p-5">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${danger ? "bg-rose-50 text-rose-600" : "bg-brand-50 text-brand-600"}`}>
          {danger ? <AlertTriangle size={19} /> : <HelpCircle size={19} />}
        </span>
        <div className="min-w-0 pt-1">
          <p id="confirm-title" className="font-bold leading-snug">{head}</p>
          {body && <p className="mt-1 text-sm text-muted">{body}</p>}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line bg-canvas/60 px-5 py-3">
        <button ref={cancelBtn} type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
        <button
          ref={okBtn}
          type="button"
          onClick={onConfirm}
          className={danger ? "btn bg-rose-600 text-white shadow-md shadow-rose-600/25 hover:bg-rose-700" : "btn-primary"}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
