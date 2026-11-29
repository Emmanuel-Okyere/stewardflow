/**
 * Awoshie SDA Church – officers elected for the year 2026 (from "OFFICERS FOR 26.pdf").
 * Titles (Elder, Eld., Mr., Mrs., Dr.) are left out of names; they can be added later in Members.
 * The same person written differently in the list uses one spelling here, e.g.
 * "Adelaide B. Ntim" = "Adelaide Boakye Ntim", "Evelyn Dei" = "Evelyn Selasie Dei",
 * "Edmund Gyebi" = "Edmund Gyebi Boakye", "Mosses Essel" = "Moses Essel",
 * "Patience Baidoo Gyateng" = "Patience Gyateng".
 */
export type Position = "HEAD" | "ASSISTANT" | "SECRETARY" | "TREASURER" | "MEMBER";
type Entry = [name: string, position?: Position];

export const DEPARTMENTS_2026: { code: string; name: string; members: Entry[] }[] = [
  { code: "SEC", name: "Secretariat", members: [["Adelaide Boakye Ntim", "HEAD"], ["Isaac Tagoe"], ["Prince Teye"], ["Evelyn Selasie Dei"]] },
  { code: "TRS", name: "Treasury", members: [["Daniel Agyei", "HEAD"], ["Priscilla Nyawuta", "ASSISTANT"], ["Kingsford Kumi"], ["Moses Essel"], ["Emmanuel Gyateng"], ["Eunice Antwi"]] },
  { code: "PM", name: "Personal Ministries", members: [["Charles Oppong", "HEAD"], ["Benjamin Kakabaah", "ASSISTANT"], ["Kofi Agyekum", "SECRETARY"]] },
  {
    code: "DEA", name: "Deacons",
    members: [["Cephas Acheampong", "HEAD"], ["Kingsford Kumi"], ["Stephen Sarfo"], ["Andrews Takyi"], ["Isaac Afena"], ["Michael Opoku"], ["William Fordjour"], ["Alex Boateng"], ["Joseph Asare"], ["Emmanuel Kofi Mensah"]],
  },
  {
    code: "DCS", name: "Deaconesses",
    members: [["Patience Gyateng", "HEAD"], ["Rose Konadu", "ASSISTANT"], ["Diana Takyi"], ["Faustina Baidoo"], ["Rita Appiah"], ["Sarah Obeng"], ["Patience Ansah"], ["Olivia Obeng"], ["Sabina Micah"], ["Grace Sam"], ["Nancy Boatemaa"], ["Juliana Akromah"]],
  },
  // No leader named in the list: the first person listed is made head (change it in Departments)
  { code: "STW", name: "Stewardship", members: [["Evans Okrah", "HEAD"], ["Albert Ntim Boakye"]] },
  { code: "IAR", name: "Interest Coordinator / Islam & Adventist Relations", members: [["Samuel Takyi", "HEAD"], ["Isaac Afena", "ASSISTANT"], ["Annamary Asare", "SECRETARY"]] },
  { code: "AMM", name: "Adventist Men's Ministries", members: [["Isaac Kobina Asare", "HEAD"], ["Michael Opoku", "ASSISTANT"]] },
  { code: "MUS", name: "Music Ministries", members: [["Eric Nkansah", "HEAD"]] },
  { code: "CHO", name: "Choir", members: [["Dominic Otoo", "HEAD"], ["Abigail Botchway", "ASSISTANT"]] },
  { code: "SBD", name: "Singing Band", members: [["Janet Akoto", "HEAD"], ["Diana Takyi", "ASSISTANT"]] },
  { code: "ORG", name: "Organist", members: [["Edmund Gyebi Boakye", "HEAD"]] },
  { code: "FAM", name: "Family Ministries", members: [["Samuel Ofori", "HEAD"], ["Samuel Agyei"], ["Esther Koramoah"], ["Margaret Appiah"], ["Edmund Gyebi Boakye", "SECRETARY"]] },
  { code: "SS", name: "Sabbath School", members: [["Dominic Otoo", "HEAD"], ["Alberta Twumwaa", "ASSISTANT"], ["Abrafi Richlove Boakye", "SECRETARY"], ["Lawrencia Takyi", "SECRETARY"]] },
  { code: "WEL", name: "Welfare", members: [["Seth Addo", "HEAD"], ["Moses Boadi", "ASSISTANT"], ["Sandra Sarfowaa Teye", "SECRETARY"]] },
  { code: "YAD", name: "Young Adults", members: [["Comfort Asare", "HEAD"], ["Daniel Agyei", "ASSISTANT"]] },
  { code: "AMB", name: "Ambassador Club", members: [["Evelyn Selasie Dei", "HEAD"], ["Moses Essel", "ASSISTANT"]] },
  { code: "ADV", name: "Adventurers Club", members: [["Dora Acquah", "HEAD"], ["Ellen Armah"]] },
  { code: "PTH", name: "Pathfinder Club", members: [["Clement Agyei", "HEAD"], ["Michael Osei"]] },
  { code: "WM", name: "Women's Ministries", members: [["Esther Koramoah", "HEAD"], ["Diana Takyi", "ASSISTANT"], ["Francisca Addo", "ASSISTANT"]] },
  { code: "YW", name: "Young Women", members: [["Hannah Amaning", "HEAD"], ["Selina Ankrah", "ASSISTANT"]] },
  { code: "CHM", name: "Children's Ministries", members: [["Clement Boakye Ntim", "HEAD"], ["Constance Owusua", "ASSISTANT"], ["Rose Tetteh"], ["Florence Asare"]] },
  // No leader named: first listed is head
  {
    code: "CMT", name: "Children's Ministry Teachers",
    members: [["Dora Acquah", "HEAD"], ["Olivia Boamah"], ["Ellen Armah"], ["Evelyn Selasie Dei"], ["Edmund Gyebi Boakye"], ["Clement Boakye Ntim"]],
  },
  { code: "COM", name: "Communication", members: [["Emmanuel Gyateng", "HEAD"], ["Austin Gyebi"], ["Michael Boakye Ntim"]] },
  { code: "TEC", name: "Technical Team", members: [["Moses Essel", "HEAD"], ["Ernest Gyateng"], ["Eunice Antwi"]] },
  { code: "CHP", name: "Chaplaincy", members: [["Samuel Agyei", "HEAD"], ["Annamary Asare"]] },
  // No leader named: first listed is head
  {
    code: "USH", name: "Ushers",
    members: [["Joseph Asare", "HEAD"], ["Abigail Botchway"], ["Helina Acquah"], ["Bridget Adofowaa"], ["Vivian Frimpomaa"], ["Doris Quaye"]],
  },
  { code: "HLT", name: "Health Ministry", members: [["Hannah Amaning", "HEAD"], ["Jemima Essel", "ASSISTANT"], ["Victoria Owusu"], ["Edmund Gyebi Boakye"]] },
  { code: "AUD", name: "Audit", members: [["Prince Teye", "HEAD"], ["Selina Ankrah"], ["Gifty Cantah"]] },
];

/** Church offices (roles) from the list */
export const ROLES_2026: Record<string, string[]> = {
  FIRST_ELDER: ["Isaac Kwasi Asare"],
  ELDER: [
    "Isaac Kwasi Asare", "Seth Nsiah", "James Nkansah", "Jonathan Essel", "Shadrack Osei Boateng",
    "Charles Oppong", "Cephas Acheampong", "Evans Okrah", "Albert Ntim Boakye", "Samuel Ofori",
    "Isaac Kobina Asare", "Samuel Agyei",
  ],
  TREASURER: ["Daniel Agyei"],
  ASST_TREASURER: ["Priscilla Nyawuta"],
  CLERK: ["Adelaide Boakye Ntim"],
  AUDITOR: ["Prince Teye", "Selina Ankrah", "Gifty Cantah"],
};

/** Groups that aren't departments: kept as committees */
export const COMMITTEES_2026: { name: string; kind: "GENERAL" | "BUDGET" | "PROGRAMME"; description: string; chair?: string; members: string[] }[] = [
  {
    name: "Elders", kind: "GENERAL", description: "Board of elders", chair: "Isaac Kwasi Asare",
    members: ["Isaac Kwasi Asare", "Seth Nsiah", "James Nkansah", "Jonathan Essel", "Shadrack Osei Boateng"],
  },
  {
    name: "Church Board", kind: "GENERAL", description: "Church board members for 2026", chair: "Isaac Kwasi Asare",
    members: [
      "Isaac Kwasi Asare", "Seth Nsiah", "James Nkansah", "Jonathan Essel", "Shadrack Osei Boateng", "Charles Oppong",
      "Cephas Acheampong", "Evans Okrah", "Albert Ntim Boakye", "Samuel Ofori", "Isaac Kobina Asare", "Samuel Agyei",
      "Daniel Agyei", "Kofi Agyekum", "Adelaide Boakye Ntim", "Patience Gyateng", "Samuel Takyi", "Dominic Otoo",
      "Eric Nkansah", "Seth Addo", "Comfort Asare", "Evelyn Selasie Dei", "Dora Acquah", "Clement Agyei",
      "Esther Koramoah", "Emmanuel Gyateng", "Moses Essel", "Clement Boakye Ntim", "Hannah Amaning", "Prince Teye",
    ],
  },
  // Starting point for plan reviews; adjust in Admin → Committees
  { name: "Finance Committee", kind: "BUDGET", description: "Reviews each department's budget", chair: "Daniel Agyei", members: ["Daniel Agyei", "Priscilla Nyawuta", "Isaac Kwasi Asare"] },
  { name: "Programmes Committee", kind: "PROGRAMME", description: "Reviews and schedules departmental programmes", chair: "Isaac Kwasi Asare", members: ["Isaac Kwasi Asare", "Adelaide Boakye Ntim"] },
];

/** Real email addresses known so far; everyone else gets a placeholder until an admin updates it */
export const KNOWN_EMAILS: Record<string, string> = {
  "Emmanuel Gyateng": "gyateng94@gmail.com",
};

export const emailFor = (name: string) => KNOWN_EMAILS[name] ?? placeholderEmail(name);

/** Placeholder email (no emails in the list); admins replace it in Members */
export const placeholderEmail = (name: string) =>
  `${name.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, "").trim().replace(/\s+/g, ".")}@awoshiesda.local`;

/** Every distinct person in the list */
export function allNames() {
  const names = new Set<string>();
  DEPARTMENTS_2026.forEach((d) => d.members.forEach(([n]) => names.add(n)));
  Object.values(ROLES_2026).forEach((l) => l.forEach((n) => names.add(n)));
  COMMITTEES_2026.forEach((c) => c.members.forEach((n) => names.add(n)));
  return [...names].sort();
}
