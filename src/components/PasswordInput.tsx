"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";

/**
 * Password field with a show/hide toggle. Checked in the browser before the form is sent:
 * `minLength` gives a plain-language message and a live hint; `matches` names the field
 * this one must equal (for "Confirm password").
 */
export function PasswordInput({
  name, id, placeholder, autoComplete = "current-password", required = true, minLength, matches, className = "",
}: {
  name: string;
  id?: string;
  placeholder?: string;
  autoComplete?: "current-password" | "new-password";
  required?: boolean;
  minLength?: number;
  matches?: string;
  className?: string;
}) {
  const [show, setShow] = useState(false);
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Re-check whenever anything in the form changes (the field we must match may change after this one)
  useEffect(() => {
    const el = input.current;
    const form = el?.form;
    if (!el || !form) return;
    const check = () => {
      const v = el.value;
      let msg = "";
      if (minLength && v && v.length < minLength) msg = `Use at least ${minLength} characters.`;
      else if (matches) {
        const other = (form.elements.namedItem(matches) as HTMLInputElement | null)?.value ?? "";
        if (v && v !== other) msg = "The passwords don't match.";
      }
      el.setCustomValidity(msg);
      setMismatch(!!matches && msg.startsWith("The passwords"));
    };
    check();
    form.addEventListener("input", check);
    return () => form.removeEventListener("input", check);
  }, [matches, minLength]);

  const long = !!minLength && value.length >= minLength;

  return (
    <div>
      <div className="relative">
        <input
          ref={input}
          id={id}
          name={name}
          type={show ? "text" : "password"}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => setTouched(true)}
          onInvalid={() => setTouched(true)}
          className={`input !pr-11 ${className}`}
          autoCapitalize="none"
          spellCheck={false}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-brand-50 hover:text-ink"
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
        >
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {minLength && !matches && (value || touched) && (
        <p className={`mt-1.5 flex items-center gap-1.5 text-xs ${long ? "text-emerald-700" : touched ? "text-rose-600" : "text-muted"}`}>
          {long && <Check size={13} />} At least {minLength} characters
        </p>
      )}
      {matches && mismatch && (value || touched) && (
        <p className={`mt-1.5 text-xs ${touched ? "text-rose-600" : "text-muted"}`}>The passwords don&apos;t match yet</p>
      )}
    </div>
  );
}
