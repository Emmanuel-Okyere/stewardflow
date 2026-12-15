"use client";
import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { useStickyPending } from "./StickyForm";
import { ConfirmDialog } from "./ConfirmDialog";

/** Words that make a confirmation a "danger" one (red button, Cancel focused) */
const DANGER = /\b(delete|remove|decline|cancel this|end|discard|switch off)\b/i;

export function SubmitButton({
  children, className = "btn-primary", name, value, formAction, confirm, noValidate,
}: {
  children: React.ReactNode;
  className?: string;
  name?: string;
  value?: string;
  formAction?: (fd: FormData) => void | Promise<void>;
  /** ask first, in the app's own dialog */
  confirm?: string;
  noValidate?: boolean;
}) {
  const { pending: formPending } = useFormStatus();
  const stickyPending = useStickyPending();
  const pending = formPending || stickyPending;
  const button = useRef<HTMLButtonElement>(null);
  const confirmed = useRef(false);
  const [asking, setAsking] = useState(false);

  return (
    <>
      <button
        ref={button}
        type="submit"
        className={className}
        disabled={pending}
        name={name}
        value={value}
        formAction={formAction}
        formNoValidate={noValidate}
        onClick={(e) => {
          if (!confirm) return;
          if (confirmed.current) {
            confirmed.current = false; // let this click through
            return;
          }
          // let the browser check required fields first, then ask
          const form = button.current?.form;
          if (form && !noValidate && !form.checkValidity()) return;
          e.preventDefault();
          setAsking(true);
        }}
      >
        {pending && <Loader2 size={16} className="animate-spin" />}
        {children}
      </button>
      {confirm && (
        <ConfirmDialog
          open={asking}
          message={confirm}
          confirmLabel={confirmLabel(button.current?.innerText.trim() ?? "", confirm)}
          danger={DANGER.test(confirm)}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            confirmed.current = true;
            button.current?.click(); // submit exactly as the original press would have
          }}
        />
      )}
    </>
  );
}

/** The button's own words ("Save and confirm"), or "Yes, remove" when it's just an icon or says "Cancel" */
function confirmLabel(text: string, message: string) {
  if (text && text.toLowerCase() !== "cancel") return text.slice(0, 40);
  const verb = message.split(/\s+/)[0]?.toLowerCase() || "continue";
  return `Yes, ${verb}`;
}
