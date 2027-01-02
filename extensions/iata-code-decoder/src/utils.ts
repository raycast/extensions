export const PAGE_SIZE = 100;

// Two-letter ISO country code → flag emoji via regional indicator symbols; empty input yields "".
export function flagEmoji(countryCode: string): string {
  return String.fromCodePoint(...[...countryCode.toUpperCase()].map((char) => 0x1f1a5 + char.charCodeAt(0)));
}
