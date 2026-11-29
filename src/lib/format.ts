export function money(amount: number, currency = "GHS") {
  try {
    return new Intl.NumberFormat("en-GH", { style: "currency", currency, minimumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function date(d: Date | string | null | undefined, withTime = false) {
  if (!d) return "—";
  const v = typeof d === "string" ? new Date(d) : d;
  return v.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function ago(d: Date) {
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return date(d);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export const POSITIONS = ["HEAD", "ASSISTANT", "SECRETARY", "TREASURER", "MEMBER"] as const;
export const positionLabel: Record<string, string> = {
  HEAD: "Head / Leader",
  ASSISTANT: "Assistant",
  SECRETARY: "Secretary",
  TREASURER: "Dept. Treasurer",
  MEMBER: "Member",
};

export const APPROVER_KINDS = ["LINE_MANAGER", "DEPARTMENT_ELDER", "DEPARTMENT_HEAD", "ROLES", "USER"] as const;

/** "1 request", "3 requests", "1 change of office", "2 changes of office" */
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}
