"use client";
import { createContext, useContext, useTransition, type ComponentProps } from "react";

const Pending = createContext(false);
/** true while a StickyForm is waiting for the server (SubmitButton shows its spinner) */
export const useStickyPending = () => useContext(Pending);

/**
 * A form wired to a server action that keeps what people typed when the action says no.
 * React 19 clears a form after its action runs, even when the action returns an error, so a refused form
 * would lose everything. This sends the form the same way (including which button was pressed) without that reset.
 */
export function StickyForm({ action, children, ...props }: Omit<ComponentProps<"form">, "action" | "onSubmit"> & { action: (fd: FormData) => void }) {
  const [pending, start] = useTransition();
  return (
    <Pending.Provider value={pending}>
      <form
        // pressed before the page is ready, the browser sends it itself: never put what was typed in the address
        method="post"
        {...props}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
          const fd = new FormData(e.currentTarget, submitter);
          start(() => action(fd));
        }}
      >
        {children}
      </form>
    </Pending.Provider>
  );
}
