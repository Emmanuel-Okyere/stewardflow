/**
 * Which paper forms an expense produces, based on its amount.
 *
 *   amount <  voucherLimit (100)          -> Payment Voucher + Honour Certificate
 *   voucherLimit <= amount < sdaThreshold  -> Expense Request Form + Honour Certificate
 *   amount >= sdaThreshold (5000)          -> Expense Request Form + SDA voucher
 *                                             (treasurer records the payment first)
 *
 * The request form exists from the moment of submission and vouchers from approval. The Honour
 * Certificate only exists once someone in the department confirms they received the money; at
 * the SDA level the same person is filled in on the SDA voucher.
 */
export type DocKind = "REQ" | "VOUCHER" | "HONOUR" | "SDA";

export const DOC_INFO: Record<DocKind, { title: string; short: string; prefix: string; numberLabel: string }> = {
  REQ: { title: "Expense Request Form", short: "Request form", prefix: "", numberLabel: "REQ NO" },
  VOUCHER: { title: "Payment Voucher", short: "Payment voucher", prefix: "PV", numberLabel: "VOUCHER NO" },
  HONOUR: { title: "Honour Certificate", short: "Honour certificate", prefix: "HC", numberLabel: "CERT NO" },
  SDA: { title: "SDA Payment Voucher", short: "SDA voucher", prefix: "SDA", numberLabel: "VOUCHER NO" },
};

export type Thresholds = { voucherLimit: number; sdaThreshold: number };

/** The forms that go with an expense of this amount */
export function documentSet(amount: number, t: Thresholds): DocKind[] {
  if (amount >= t.sdaThreshold) return ["REQ", "SDA"];
  if (amount >= t.voucherLimit) return ["REQ", "HONOUR"];
  return ["VOUCHER", "HONOUR"];
}

export function documentsFor(category: string, amount: number, t: Thresholds): DocKind[] {
  return category === "EXPENSE" ? documentSet(amount, t) : [];
}

/** Forms already issued on a request (fixed at approval), else what its amount calls for */
export function requestDocs(
  r: { docKind: string | null; amount: number; type: { category: string } },
  t: Thresholds,
): DocKind[] {
  if (r.docKind) return r.docKind.split(",").filter((k): k is DocKind => k in DOC_INFO);
  return documentsFor(r.type.category, r.amount, t);
}

type AckState = { ackDueAt: Date | null; ackAt: Date | null; settledAt: Date | null; certNo: string | null };

/** Paid, and still waiting for someone in the department to confirm they received the money */
export const awaitingAck = (r: Pick<AckState, "ackDueAt" | "ackAt">) => !!r.ackDueAt && !r.ackAt;

/** The certificate is ready once receipt is confirmed (or was issued on a payment made before that step existed) */
export const certificateReady = (r: AckState) => !!r.certNo && (!!r.ackAt || (!!r.settledAt && !r.ackDueAt));

/** The forms that can be printed now */
export function printableDocs(r: Parameters<typeof requestDocs>[0] & AckState, t: Thresholds): DocKind[] {
  return requestDocs(r, t).filter((k) => k !== "HONOUR" || certificateReady(r));
}

/** The number printed on a form: the request's ref for the REQ form, otherwise the issued number */
export function docNumber(kind: DocKind, r: { refNo: string; docNo: string | null; certNo: string | null }) {
  if (kind === "REQ") return r.refNo;
  if (kind === "HONOUR") return r.certNo;
  return r.docNo;
}

/** Plain-English reason for the forms, e.g. "Under GH₵100" */
export function bandLabel(amount: number, t: Thresholds, fmt: (n: number) => string) {
  if (amount >= t.sdaThreshold) return `${fmt(t.sdaThreshold)} and above`;
  if (amount >= t.voucherLimit) return `${fmt(t.voucherLimit)} to under ${fmt(t.sdaThreshold)}`;
  return `Under ${fmt(t.voucherLimit)}`;
}

/* ------------------------------------------------------------------ */
/* Amount in words: "Two Thousand One Hundred and Fifty Ghana Cedis"   */
/* ------------------------------------------------------------------ */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", "Thousand", "Million", "Billion"];

function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r) {
    const words = r < 20 ? ONES[r]! : `${TENS[Math.floor(r / 10)]}${r % 10 ? `-${ONES[r % 10]}` : ""}`;
    parts.push(h ? `and ${words}` : words);
  }
  return parts.join(" ");
}

export function integerToWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const groups: string[] = [];
  let i = 0;
  while (n > 0 && i < SCALES.length) {
    const chunk = n % 1000;
    if (chunk) groups.unshift(`${under1000(chunk)}${SCALES[i] ? ` ${SCALES[i]}` : ""}`);
    n = Math.floor(n / 1000);
    i++;
  }
  // British style: "One Thousand and Fifty"
  if (groups.length > 1 && !groups[groups.length - 1]!.includes("Hundred") && !groups[groups.length - 1]!.includes(" ")) {
    groups[groups.length - 1] = `and ${groups[groups.length - 1]}`;
  }
  return groups.join(" ");
}

const CURRENCY_WORDS: Record<string, [string, string, string, string]> = {
  GHS: ["Ghana Cedi", "Ghana Cedis", "Pesewa", "Pesewas"],
  NGN: ["Naira", "Naira", "Kobo", "Kobo"],
  KES: ["Kenya Shilling", "Kenya Shillings", "Cent", "Cents"],
  UGX: ["Uganda Shilling", "Uganda Shillings", "Cent", "Cents"],
  ZAR: ["Rand", "Rand", "Cent", "Cents"],
  XOF: ["CFA Franc", "CFA Francs", "Centime", "Centimes"],
  USD: ["US Dollar", "US Dollars", "Cent", "Cents"],
  CAD: ["Canadian Dollar", "Canadian Dollars", "Cent", "Cents"],
  GBP: ["Pound", "Pounds", "Penny", "Pence"],
  EUR: ["Euro", "Euros", "Cent", "Cents"],
};

export function amountInWords(amount: number, currency = "GHS") {
  const [one, many, minorOne, minorMany] = CURRENCY_WORDS[currency] ?? [currency, currency, "Cent", "Cents"];
  const whole = Math.floor(amount + 1e-9);
  const minor = Math.round((amount - whole) * 100);
  let out = `${integerToWords(whole)} ${whole === 1 ? one : many}`;
  if (minor) out += `, ${integerToWords(minor)} ${minor === 1 ? minorOne : minorMany}`;
  return `${out} Only`;
}

/* ------------------------------------------------------------------ */
/* Payment / receipt methods                                           */
/* ------------------------------------------------------------------ */
export const PAYMENT_METHODS = ["Cash", "Cheque", "Mobile Money", "Bank Transfer"] as const;
export const RECEIPT_METHODS = ["Cash", "Mobile Money", "Bank Deposit", "Cheque"] as const;

export const SIGNS_AS = {
  ELDER: "Elder in Charge",
  PASTOR: "Church Pastor",
  TREASURER: "Treasurer",
} as const;

/** Which signature line an approval belongs to; older rows without signsAs fall back to the step name */
export function slotOf(a: { signsAs: string | null; name: string }): keyof typeof SIGNS_AS | null {
  if (a.signsAs === "ELDER" || a.signsAs === "PASTOR" || a.signsAs === "TREASURER") return a.signsAs;
  if (/elder in charge/i.test(a.name)) return "ELDER";
  if (/pastor|first elder/i.test(a.name)) return "PASTOR";
  if (/treasur|receipt of funds/i.test(a.name)) return "TREASURER";
  return null;
}
