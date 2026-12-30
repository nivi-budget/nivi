/** A number a person or a bank wrote, in either way: 1,234.50 and 1.234,50.
 *  A comma before one or two last digits is a decimal comma, and points between
 *  groups of three are no decimals: no amount of money has three. */
export function plainNumber(raw: string): number | null {
  const t = raw.replace(/[\s\u00A0\u202F$\u20AC\u00A3\u20B9]/g, "").replace(/^(EUR|USD|GBP|INR)|(EUR|USD|GBP|INR)$/gi, "");
  if (!/\d/.test(t)) return null;
  const european = /^[-+]?(\d+|[1-9]\d{0,2}(\.\d{3})+),\d{1,2}$/.test(t) || /^[-+]?[1-9]\d{0,2}(\.\d{3})+$/.test(t);
  const v = Number(european ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""));
  return Number.isFinite(v) ? v : null;
}
