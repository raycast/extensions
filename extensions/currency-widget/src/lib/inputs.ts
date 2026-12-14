export type RawInputs = { amount?: string; from?: string; to?: string };

export type ParsedInputs =
  | { ok: true; amount: number; from: string; to: string }
  | { ok: false; problems: string[]; from?: string; to?: string };

const CODE_PATTERN = /^[A-Z0-9]{2,10}$/;

/**
 * Parses "1", "250.5", "1,5", "1,000", "1.000,50", "1'000" etc.
 * Returns null when the text is not a positive finite number.
 */
export function parseAmount(raw: string | undefined): number | null {
  let s = (raw ?? "").trim().replace(/[\s_']/g, "");
  if (!s) return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    // Both present: whichever comes last is the decimal separator.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma !== -1) {
    // Only commas: "1,000" / "1,000,000" are thousands, anything else ("1,5", "0,001") is a decimal comma.
    s = /^[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  }

  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeCode(raw: string | undefined): string {
  return (raw ?? "").trim().toUpperCase();
}

export function parseInputs(raw: RawInputs): ParsedInputs {
  const problems: string[] = [];

  const amount = parseAmount(raw.amount);
  if (amount === null) {
    problems.push(raw.amount?.trim() ? `Amount "${raw.amount.trim()}" isn't a positive number` : "Amount is empty");
  }

  const from = normalizeCode(raw.from);
  const to = normalizeCode(raw.to);
  for (const [label, code] of [
    ["From", from],
    ["To", to],
  ] as const) {
    if (!code) problems.push(`${label} currency is empty`);
    else if (!CODE_PATTERN.test(code)) problems.push(`${label} currency "${code}" isn't a valid code`);
  }

  if (problems.length > 0 || amount === null) return { ok: false, problems, from, to };
  return { ok: true, amount, from, to };
}
