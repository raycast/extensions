const GROUPED_BY_COMMA = /^[1-9]\d{0,2}(,\d{3})+$/;

/**
 * Parses user input such as `10000`, `10,000.50`, `10.000,50`, `$10 000` or `4,5%`.
 * Returns `undefined` when the text is not a non-negative number.
 *
 * A lone comma is ambiguous: amounts read `10,000` as ten thousand, rates and durations read `4,125` as a decimal.
 */
export function parseNumber(text: string | undefined, kind: "amount" | "decimal" = "decimal"): number | undefined {
  let value = (text ?? "").replace(/[\s'’_%\p{Sc}]/gu, "");

  const lastComma = value.lastIndexOf(",");
  const lastDot = value.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    const [group, decimal] = lastComma > lastDot ? [".", ","] : [",", "."];
    const [whole, ...fraction] = value.split(decimal);
    const groups = whole.split(group);
    const isGrouped = /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((part) => /^\d{3}$/.test(part));
    if (!isGrouped || fraction.length !== 1) return undefined;
    value = `${groups.join("")}.${fraction[0]}`;
  } else if (kind === "amount" && GROUPED_BY_COMMA.test(value)) {
    value = value.replaceAll(",", "");
  } else {
    value = value.replace(",", ".");
  }

  return /^(\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : undefined;
}
