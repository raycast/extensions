export function normalise(input) {
  return input
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/\bfree[ \t]+t3\b/gi, "ft3")
    .replace(/\b(?:urine[ \t]+)?pregnancy[ \t]+test\b/gi, "upt")
    .replace(/[ \t]*[:=][ \t]*/g, (separator, offset, text) =>
      /^[+-]?(?:\d|\.\d)/.test(text.slice(offset + separator.length))
        ? " ="
        : " ",
    )
    .replace(/([<>≤≥])\s+(?=[+-]?[\d.])/g, "$1")
    .replace(/([a-z0-9])([<>≤≥])/gi, "$1 $2")
    .replace(/\b(\d+)\s+(?:years?|yrs?|y)\b/gi, "$1y");
}
export function invalidWeek(input) {
  const tokens = input.matchAll(
    /(?:^|[\s,;])([^\s,;]+)\s*(?:weeks?|wks?)\b/gi,
  );
  for (const match of tokens) {
    if (!/^=?\d+$/.test(match[1])) return true;
    const before = input.slice(0, match.index).trimEnd();
    if (/(?:[\p{Pd}−+./~±<>≤≥]|\bto)$/iu.test(before)) return true;
    if (/\b(?:pregnant|pregnancy)\s+=?\d+$/i.test(before)) return true;
  }
  return false;
}
export function adultAge(input) {
  const match = input.match(/(?:^|\s)(\d+)(?:years?|yrs?|y)\b/i);
  if (!match || +match[1] < 18) return { input };
  return { age: +match[1], input: input.replace(match[0], " ").trim() };
}
export function relation(value, op, cut, inclusive, low) {
  if (cut == null || value === undefined) return "no";
  const d = low ? value - cut : cut - value;
  if (!op) return d < 0 || (d === 0 && inclusive) ? "yes" : "no";
  const toward = low ? "<≤".includes(op) : ">≥".includes(op);
  const open = "<>".includes(op);
  if (toward)
    return d < 0 || (d === 0 && (inclusive || open)) ? "yes" : "maybe";
  return d > 0 || (d === 0 && (!inclusive || open)) ? "no" : "maybe";
}
export function classify([lo, hi], value, op = "") {
  if (value === undefined) return null;
  const below = relation(value, op, lo, false, true);
  const above = relation(value, op, hi, lo === null, false);
  if (below === "yes") return "Low";
  if (above === "yes") return lo === null ? "At or above limit" : "High";
  if (below === "maybe" || above === "maybe") return "Indeterminate";
  return lo === null ? "Below limit" : "Within range";
}
