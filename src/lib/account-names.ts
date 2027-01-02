/** Account names typed by people, compared and shortened. No database access here. */

/** " SAINTS Support-Fund " → " saint support fund ": lower case, whole words, no plural s */
const words = (s: string) => ` ${s.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)).join(" ")} `;

/** Does this account belong to the department? "S.D.A CHURCH-SAINT SUPPORT FUND" and "SSF account" both match Saints Support Fund (SSF) */
export function accountIsFor(account: string, dept: { name: string; code?: string | null }) {
  const a = words(account), name = words(dept.name), code = words(dept.code ?? "");
  return (name.trim() !== "" && a.includes(name)) || (code.trim() !== "" && a.includes(code));
}

const calm = (s: string) => (s === s.toUpperCase() ? s.replace(/[A-Za-z]{4,}/g, (w) => w[0]! + w.slice(1).toLowerCase()) : s);

/** Tab labels: when the other accounts repeat the main account's name, show only what differs */
export function shortAccountName(name: string, main: string | null, others: string[]) {
  const starts = (n: string) => !!main && n.length > main.length && n.toLowerCase().startsWith(main.toLowerCase()) && /^[^A-Za-z0-9]/.test(n.slice(main.length));
  if (name === main) return others.some(starts) ? "Main" : name;
  return starts(name) ? calm(name.slice(main!.length).replace(/^[^A-Za-z0-9]+/, "")) || name : name;
}
