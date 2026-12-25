import { Cache, getPreferenceValues } from "@raycast/api";

/** The line to show, and the value to copy. */
export type Answer = { line: string; value: string };

/** Answers a sum, a unit conversion or a price; undefined for any other text. */
export async function answer(text: string): Promise<Answer | undefined> {
  if (text.length > 120 || !/\d/.test(text)) return;
  const total = sum(text);
  if (total !== undefined) return { line: `= ${short(total)} (copied)`, value: short(total) };
  const asked = quantity(text);
  if (!asked) return;
  const found = convert(...asked) ?? (await money(...asked));
  return found && { line: `${text} = ${found.value} ${found.unit} (copied)`, value: found.value };
}

/** Decimals that show at least three digits of a small number, and never fewer than `least`. */
function places(value: number, least: number) {
  return Math.min(Math.max(2 - Math.floor(Math.log10(Math.abs(value))), least), 20);
}

function short(value: number) {
  const size = Math.abs(value);
  const digits = size > 0 && size < 1 ? places(value, 6) : size < 1000 ? 4 : 2;
  return (value + 0).toFixed(digits).replace(/\.?0+$/, "");
}

/** Reads 1,250.50 and 1.250,50 alike. One comma before exactly three digits groups thousands. */
function number(text: string) {
  const count = (sign: string) => text.split(sign).length - 1;
  const grouped = (sign: string) => {
    const [first, ...rest] = text.split(sign);
    return /^.{1,3}$/.test(first) && first !== "0" && rest.every((part) => part.length === 3);
  };
  const [commas, dots] = [count(","), count(".")];
  const plain = () => {
    if (commas === 0 && dots < 2) return text;
    if (commas === 0 && grouped(".")) return text.replaceAll(".", "");
    if (dots === 0 && grouped(",")) return text.replaceAll(",", "");
    if (dots === 1 && text.indexOf(",") < text.indexOf(".")) return text.replaceAll(",", "");
    return commas === 1 ? text.replaceAll(".", "").replace(",", ".") : "";
  };
  const value = parseFloat(plain());
  return Number.isNaN(value) ? undefined : value;
}

const SIGNS = [
  ["×", "*"],
  ["·", "*"],
  [" x ", " * "],
  ["÷", " / "],
  ["−", " - "],
  ["–", "-"],
  ["**", "^"],
  ["% of ", "% * "],
];

function sum(text: string) {
  let rest = SIGNS.reduce((t, [from, to]) => t.replaceAll(from, to), text.replace(/[= ]+$/, "").toLowerCase()).replace(
    /^(.*?)% off (.*)$/s,
    "$2 - $1%",
  );
  // Dates, scores and phone numbers (24/12/2026, 9-5, 011-555) are not sums: "-" and "/"
  // count only with spaces around them, unless a clearer sign or a bracket is present.
  if (!/[*^+(]| \/ | - /.test(rest)) return;
  let operators = 0;

  const take = (signs: string) => {
    rest = rest.trimStart();
    if (!rest || !signs.includes(rest[0])) return;
    const sign = rest[0];
    rest = rest.slice(1);
    if ("+-*/^".includes(sign)) operators++;
    return sign;
  };
  // Each step gives a value and whether it is a bare percentage: 340 + 12% adds 12% of 340.
  type Step = [value: number, percent: boolean];
  const add = (): Step => {
    let [value, percent] = multiply();
    for (let sign; (sign = take("+-")); percent = false) {
      const [right, part] = multiply();
      value += (sign === "+" ? 1 : -1) * (part ? value * right : right);
    }
    return [value, percent];
  };
  const multiply = (): Step => {
    let [value, percent] = power();
    for (let sign; (sign = take("*/")); percent = false) {
      const [right] = power();
      value = sign === "*" ? value * right : value / right;
    }
    return [value, percent];
  };
  const power = (): Step => {
    if (take("-")) {
      operators--; // "-5" alone is not a sum
      const [value, percent] = power();
      return [-value, percent];
    }
    let value = atom();
    if (take("^")) value = value ** power()[0];
    return take("%") ? [value / 100, true] : [value, false];
  };
  const atom = (): number => {
    if (take("(")) {
      const [value] = add();
      return take(")") ? value : NaN;
    }
    rest = rest.trimStart();
    const digits = rest.match(/^[\d.,]*/)![0];
    rest = rest.slice(digits.length);
    return number(digits) ?? NaN;
  };

  const [value] = add();
  return !rest.trim() && operators > 0 && Number.isFinite(value) ? value : undefined;
}

type Quantity = [amount: number, unit: string, wanted?: string];
const SIZES: Record<string, number> = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, bn: 1e9, B: 1e9 };

/** "35,000 ft", "$50", "50 usd to gbp" become amount, unit, wanted unit. */
function quantity(text: string): Quantity | undefined {
  const plain = text.replaceAll("\u00a0", " ");
  const word = [" to ", " in ", " → ", " -> "].find((w) => plain.includes(w));
  const at = word ? plain.indexOf(word) : plain.length;
  const wanted = word && plain.slice(at + word.length).trim();
  const parts = plain.slice(0, at).match(/^(\D*)(\d(?:.*\d)?)(\D*)$/s);
  if (!parts) return;
  const before = parts[1].trim();
  const sign = before.replace(/[-−]+$/, "");
  const [unit, after] = [sign.trim(), parts[3].trim()];
  const amount = number(/^[\d.,]+$/.test(parts[2]) ? parts[2] : "");
  if (amount === undefined || !(unit || after)) return;
  // "$1.5M": keep the size next to the sign.
  if (unit && after && !(after in SIZES)) return;
  return [sign === before ? amount : -amount, unit && after ? `${after} ${unit}` : unit || after, wanted];
}

/** Names, group, size in the group's base unit, and what it turns into when nothing is asked for. */
const UNITS: [names: string, group: string, size: number, into: string][] = [
  ["m|metres|meters|metre|meter", "length", 1, "ft"],
  ["ft|feet|foot", "length", 0.3048, "m"],
  ["in|inch|inches", "length", 0.0254, "cm"],
  ["cm", "length", 0.01, "in"],
  ["mm", "length", 0.001, "in"],
  ["yd|yards|yard", "length", 0.9144, "m"],
  ["km", "length", 1000, "mi"],
  ["mi|mile|miles", "length", 1609.344, "km"],
  ["nm|nmi", "length", 1852, "km"],
  ["kt|kts|knots|knot", "speed", 1.852, "km/h"],
  ["km/h|kmh|kph", "speed", 1, "mph"],
  ["mph", "speed", 1.609344, "km/h"],
  ["m/s", "speed", 3.6, "kt"],
  ["fpm|ft/min", "speed", 0.018288, "m/s"],
  ["kg|kgs", "weight", 1, "lb"],
  ["lb|lbs|pounds", "weight", 0.45359237, "kg"],
  ["g|grams", "weight", 0.001, "oz"],
  ["oz|ounces", "weight", 0.028349523125, "g"],
  ["l|litres|liters|litre|liter", "volume", 1, "gal"],
  ["ml", "volume", 0.001, "fl oz"],
  ["gal|gallons|gallon", "volume", 3.785411784, "L"],
  ["fl oz", "volume", 0.0295735295625, "ml"],
  ["hpa|mbar|mb", "pressure", 1, "inHg"],
  ["inhg", "pressure", 33.8638866667, "hPa"],
  ["psi", "pressure", 68.9475729, "bar"],
  ["bar", "pressure", 1000, "psi"],
  ["°c|c|celsius", "temperature", 1.8, "°F"],
  ["°f|f|fahrenheit", "temperature", 1, "°C"],
];

function convert(amount: number, from: string, wanted?: string) {
  const find = (name: string) => UNITS.find(([names]) => names.split("|").includes(name.toLowerCase()));
  const source = find(from);
  const target = source && find(wanted ?? source[3]);
  if (!target || source[1] !== target[1] || source === target) return;
  const degrees = source[1] === "temperature";
  // Zero degrees Celsius is 32 Fahrenheit; every other scale starts at zero.
  const start = ([names]: typeof source) => (names.startsWith("°c") ? 32 : 0);
  const value = (amount * source[2] + start(source) - start(target)) / target[2];
  // Enough digits to use, few enough to read.
  const scale = 10 ** (value && Math.abs(value) < 100 && !degrees ? places(value, 3) : 1);
  const rounded = (Math.sign(value) * Math.round(Math.abs(value) * scale)) / scale;
  return { value: short(rounded), unit: degrees ? source[3] : (wanted ?? source[3]) };
}

const CURRENCIES =
  "EUR USD GBP CHF JPY CNY AUD CAD NZD SEK NOK DKK PLN CZK HUF RON BGN TRY ILS AED SAR MAD EGP ZAR INR THB SGD HKD KRW IDR MYR PHP VND BRL MXN ARS CLP COP ISK RSD ALL GEL UAH".split(
    " ",
  );
const NAMES: Record<string, string> = {
  $: "USD",
  us$: "USD",
  dollar: "USD",
  dollars: "USD",
  "€": "EUR",
  euro: "EUR",
  euros: "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₹": "INR",
};
const currency = (unit: string) => NAMES[unit.toLowerCase()] ?? CURRENCIES.find((code) => code === unit.toUpperCase());

/** Prices turn into your currency, and prices already in it into dollars or euros, unless asked otherwise. */
async function money(amount: number, unit: string, wanted?: string) {
  const [name, size = ""] = unit.split(/ (.*)/s).reverse().filter(Boolean);
  const from = currency(name);
  if (!from || (size && !(size in SIZES))) return;
  const own = getPreferenceValues<Preferences>().currency?.trim().toUpperCase();
  const to = wanted === undefined ? [own, "USD", "EUR"].find((code) => code && code !== from) : currency(wanted);
  if (!to || from === to) return;
  const price = await rate(from, to);
  if (price) return { value: (amount * (size ? SIZES[size] : 1) * price).toFixed(2), unit: to };
}

/** The day's rate, kept for 12 hours. Only the two currency codes are sent. */
async function rate(from: string, to: string) {
  const cache = new Cache();
  const key = `${from}-${to}`;
  const kept = JSON.parse(cache.get(key) ?? "{}");
  if (Date.now() - kept.time < 12 * 3600e3) return kept.rate as number;
  try {
    const url = `https://api.frankfurter.dev/v2/rate/${from}/${to}`.toLowerCase();
    const reply = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const { rate } = (await reply.json()) as { rate?: number };
    if (rate) cache.set(key, JSON.stringify({ rate, time: Date.now() }));
    return rate;
  } catch {
    return;
  }
}
