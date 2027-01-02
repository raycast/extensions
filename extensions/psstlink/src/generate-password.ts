const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";
const SYMBOLS = "!@#$%^&*()-_=+[]{}.,?";

export interface GeneratePasswordOptions {
  length?: number;
  includeSymbols?: boolean;
}

export function generateStrongPassword(options: GeneratePasswordOptions = {}): string {
  const length = Math.min(Math.max(options.length ?? 20, 12), 128);
  const includeSymbols = options.includeSymbols !== false;

  let pool = LOWER + UPPER + DIGITS;
  if (includeSymbols) pool += SYMBOLS;

  const required: string[] = [pickChar(LOWER), pickChar(UPPER), pickChar(DIGITS)];
  if (includeSymbols) {
    required.push(pickChar(SYMBOLS));
  }

  const chars = [...required];
  while (chars.length < length) {
    chars.push(pickChar(pool));
  }

  shuffle(chars);
  return chars.join("");
}

function pickChar(alphabet: string): string {
  const index = crypto.getRandomValues(new Uint8Array(1))[0]! % alphabet.length;
  return alphabet[index]!;
}

function shuffle<T>(items: T[]): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = crypto.getRandomValues(new Uint8Array(1))[0]! % (i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
}
