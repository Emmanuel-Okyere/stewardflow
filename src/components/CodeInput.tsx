"use client";
import { useRef } from "react";

/** One box for the six digits (or a backup code). Six digits send the form by themselves when `auto` is on. */
export function CodeInput({ name = "code", id = "code", auto = false, backup = false, focus = true }: { name?: string; id?: string; auto?: boolean; backup?: boolean; focus?: boolean }) {
  const sent = useRef("");
  return (
    <input
      id={id}
      name={name}
      key={backup ? "backup" : "app"}
      required
      autoFocus={focus}
      autoComplete={backup ? "off" : "one-time-code"}
      inputMode={backup ? "text" : "numeric"}
      autoCapitalize="none"
      spellCheck={false}
      maxLength={backup ? 12 : 7}
      pattern={backup ? undefined : "[0-9]{3} ?[0-9]{3}"}
      title={backup ? undefined : "The six digits in your authenticator app"}
      placeholder={backup ? "xxxx-xxxx" : "000000"}
      onInput={(e) => {
        const el = e.currentTarget;
        const v = el.value.replace(/\s/g, "");
        if (auto && !backup && /^\d{6}$/.test(v) && sent.current !== v) {
          sent.current = v;
          el.form?.requestSubmit();
        }
      }}
      className="input !py-3 text-center font-mono !text-2xl font-bold tracking-[.3em]"
    />
  );
}
