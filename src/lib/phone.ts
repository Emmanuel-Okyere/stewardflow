import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";

/** Normalise what people type ("024 412 3456", "+233244123456") to E.164, or null if invalid */
export function toE164(raw: string | null | undefined, country = "GH"): string | null {
  const v = raw?.trim();
  if (!v) return null;
  const p = parsePhoneNumberFromString(v, country as CountryCode);
  return p?.isValid() ? p.number : null;
}

export function displayPhone(e164: string | null | undefined) {
  if (!e164) return "";
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
