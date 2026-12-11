export * from "./api";

/**
 * A key-value object of the known time ranges for the Wakatime Summary.
 * A `true` value means you can query for that range without a PRO subscription
 */
export const KNOWN_RANGES = {
  Today: true,
  Yesterday: true,
  "Last 7 Days": true,
  "Last 7 Days from Yesterday": true,
  "Last 14 Days": false,
  "Last 30 Days": false,
  "This Week": false,
  "Last Week": false,
  "This Month": false,
  "Last Month": false,
} as const;

export function getDuration(seconds: number | undefined | null) {
  const getAmount = (rem: number, rate: number, unit: string) => {
    const num = Math.floor(rem / rate);
    return [num === 0 ? "" : `${num} ${unit}`, Math.floor(rem - num * rate)] as const;
  };

  let rem = seconds;
  if (rem == null) return "0 sec";

  let [hours, minutes, sec] = ["", "", ""];

  [hours, rem] = getAmount(rem, 60 * 60, "hr");
  [minutes, rem] = getAmount(rem, 60, "min");
  [sec, rem] = getAmount(rem, 1, "sec");

  return [hours, minutes, sec].filter(Boolean).join(" ") || "0 sec";
}

/**
 * It takes a country code, converts it to uppercase, splits it into an array of characters, maps each
 * character to its corresponding code point, and then returns a string of the code points
 * @param {string} countryCode - The country code of the country you want to get the flag emoji for.
 * @returns An emoji for the country code passed in.
 */
export function getFlagEmoji(countryCode: string) {
  const codePoints = countryCode
    .toUpperCase()
    .split("")
    .map((char) => 127397 + char.charCodeAt(0));

  return String.fromCodePoint(...codePoints);
}
