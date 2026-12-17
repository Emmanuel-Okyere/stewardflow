/** Request titles: tidying what people type, so the same title is always written the same way. Safe in the browser. */

const SMALL = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "of", "on", "or", "per", "the", "to", "via", "with"]);

/** "  sound EQUIPMENT for youth  programme " → "Sound Equipment for Youth Programme"; keeps short acronyms (SSF, AY) and words like "McDonald" */
export function formatTitle(raw: string): string {
  const words = raw.replace(/\s+/g, " ").trim().replace(/\s*([,;:])\s*/g, "$1 ").split(" ").filter(Boolean);
  return words
    .map((w, i) => {
      const letters = w.replace(/[^A-Za-z]/g, "");
      if (!letters) return w;
      // acronyms the person typed in capitals (2–4 letters), and mixed-case words like "iPad" or "McDonald"
      if (letters.length >= 2 && letters.length <= 4 && letters === letters.toUpperCase() && !SMALL.has(letters.toLowerCase())) return w;
      if (/[a-z][A-Z]/.test(w)) return w;
      const lower = w.toLowerCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      // capitalise the first letter of each part: "pre-school" → "Pre-School", "children's" → "Children's"
      return lower.replace(/(^|[-/(“"])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
    })
    .join(" ")
    .slice(0, 120);
}

/** The matching key: case, spacing and punctuation don't matter */
export const titleKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
