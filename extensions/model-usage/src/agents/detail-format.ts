const FILLED_CELL = "▰";
const EMPTY_CELL = "▱";

/** A text bar such as "▰▰▰▰▰▰▱▱▱▱▱▱" for a 0–100 value (clamped), `width` cells wide. */
export function generateAsciiBar(value: number, width = 12): string {
  const share = Math.min(100, Math.max(0, value)) / 100;
  const filled = Math.round(share * width);
  return FILLED_CELL.repeat(filled) + EMPTY_CELL.repeat(width - filled);
}
