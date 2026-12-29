/**
 * An SMS part holds 160 plain characters, but one character outside the basic SMS alphabet (₵, a curly quote,
 * a long dash) cuts every part to 70 and so doubles or triples the price. Swap those for plain ones.
 * Letters in names (ɛ, ɔ) are left alone.
 */
export const plainSms = (t: string) =>
  t
    .replace(/(?:GH)?₵\s*/g, "GHS ")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/[·•]/g, "-")
    .replace(/→/g, "to")
    .replace(/…/g, "...")
    .replace(/[\u00a0\u2009\u202f]/g, " ");

const BASIC = /^[\n\r @£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

/** How many SMS a text is charged as */
export function smsParts(t: string) {
  const plain = BASIC.test(t);
  const length = plain ? t.length + (t.match(/[\^{}\\[~\]|€]/g)?.length ?? 0) : t.length;
  return length <= (plain ? 160 : 70) ? 1 : Math.ceil(length / (plain ? 153 : 67));
}
