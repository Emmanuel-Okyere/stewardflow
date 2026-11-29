/**
 * Departmental report template, adapted from the "Departmental Leader's Report" format.
 * Admins choose which sections are required per reporting cycle; everything else is optional
 * and simply left out of the printed report when blank.
 * Programme updates and the financial summary are filled in from StewardFlow automatically.
 */
export type Field = { key: string; label: string; type: "text" | "textarea" | "number"; hint?: string };
export type Section = { key: string; number: string; title: string; hint?: string; fields: Field[]; auto?: boolean };

export const REPORT_SECTIONS: Section[] = [
  {
    key: "introduction", number: "1", title: "Introduction",
    fields: [{ key: "introduction", label: "Summary of the period", type: "textarea", hint: "Activities, achievements and direction of the department in a few lines" }],
  },
  {
    key: "objectives", number: "2", title: "Objectives",
    fields: [{ key: "objectives", label: "Key objectives for the period", type: "textarea", hint: "One per line" }],
  },
  {
    key: "programmes", number: "3", title: "Programmes", auto: true,
    hint: "Programmes from your approved plan for this period. Mark how each one went.",
    fields: [
      { key: "programmesCount", label: "Other programmes organised (not in the plan)", type: "number" },
      { key: "keyEvents", label: "Key events (e.g. congress, retreat, rally, convention)", type: "textarea" },
      { key: "participation", label: "Participation", type: "textarea" },
    ],
  },
  {
    key: "training", number: "4", title: "Training and capacity building",
    fields: [
      { key: "leadershipTraining", label: "Leadership training sessions", type: "textarea" },
      { key: "workshops", label: "Workshops or seminars", type: "textarea" },
      { key: "resources", label: "Resource materials distributed", type: "textarea" },
    ],
  },
  {
    key: "evangelism", number: "5", title: "Evangelism and outreach",
    fields: [
      { key: "campaigns", label: "Evangelistic campaigns supported", type: "textarea" },
      { key: "baptisms", label: "Souls baptised through the department", type: "number" },
      { key: "outreach", label: "Community outreach", type: "textarea" },
      { key: "bibleStudies", label: "Bible studies or small groups", type: "textarea" },
    ],
  },
  {
    key: "collaboration", number: "6", title: "Collaboration",
    fields: [
      { key: "membersActive", label: "Members actively participating", type: "number" },
      { key: "visits", label: "Visits made", type: "textarea" },
      { key: "mentorship", label: "Mentorship or support given", type: "textarea" },
      { key: "structure", label: "How well the department's structure is functioning", type: "textarea" },
    ],
  },
  {
    key: "financial", number: "7", title: "Financial summary", auto: true,
    hint: "Budget, income and spending are taken from StewardFlow. Add anything outstanding.",
    fields: [
      { key: "outstanding", label: "Outstanding obligations", type: "number" },
      { key: "financialNotes", label: "Notes", type: "textarea" },
    ],
  },
  {
    key: "achievements", number: "8", title: "Achievements",
    fields: [
      { key: "growth", label: "Growth", type: "textarea" },
      { key: "successes", label: "Successes", type: "textarea" },
      { key: "strengths", label: "Strengths", type: "textarea" },
      { key: "improvements", label: "Improvements", type: "textarea" },
      { key: "impactStories", label: "Impact stories", type: "textarea" },
    ],
  },
  { key: "challenges", number: "9", title: "Challenges", fields: [{ key: "challenges", label: "Challenges encountered", type: "textarea" }] },
  { key: "recommendations", number: "10", title: "Recommendations", fields: [{ key: "recommendations", label: "Recommendations and focus for the next period", type: "textarea" }] },
  { key: "conclusion", number: "11", title: "Conclusion", fields: [{ key: "conclusion", label: "Conclusion", type: "textarea" }] },
];

export const DEFAULT_REQUIRED = ["introduction", "programmes", "challenges", "recommendations"];

export type Answers = Record<string, string>;

export function parseAnswers(json: string | null | undefined): Answers {
  try {
    const v = JSON.parse(json || "{}");
    return v && typeof v === "object" ? (v as Answers) : {};
  } catch {
    return {};
  }
}

export const sectionHasContent = (s: Section, a: Answers) => s.fields.some((f) => (a[f.key] ?? "").toString().trim() !== "");

export function requiredList(cycle: { requiredSections: string | null }) {
  return (cycle.requiredSections ?? DEFAULT_REQUIRED.join(",")).split(",").map((x) => x.trim()).filter(Boolean);
}

/** Sections that are required but empty. Auto sections count as filled when programme updates exist */
export function missingRequired(required: string[], a: Answers, hasProgrammeUpdates: boolean) {
  return REPORT_SECTIONS.filter(
    (s) => required.includes(s.key) && !sectionHasContent(s, a) && !(s.key === "programmes" && hasProgrammeUpdates) && s.key !== "financial",
  );
}
