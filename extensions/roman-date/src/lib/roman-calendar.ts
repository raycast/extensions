/**
 * Roman date engine.
 *
 * Conventions follow the nunc.ch calculator (nunc-dies-romanus v0.7.0):
 * - internal years are astronomical (1 BCE = 0, 2 BCE = -1);
 *   civil years shown to the user have no year zero (-753 = 753 BCE);
 * - the input date is read in the civil calendar of its time: Gregorian from
 *   15 October 1582, Julian before;
 * - the Roman form is always computed in the Julian calendar; the Gregorian
 *   adjustment option decides whether a Gregorian date is first converted to
 *   Julian (on) or read as is (off, the site's default);
 * - leap years follow Celsus (Digest 50, 16, 98): 24 February = a. d. VI,
 *   25 February = a. d. bis VI Kal. Mart.;
 * - Quinctilis becomes Iulius in 44 BCE, Sextilis becomes Augustus in 8 BCE;
 * - the displayed year (A.V.C. or A.D.) is the year of the day itself, not of the Kalends it counts toward.
 */

export type YearCounting = "auc" | "ad";
export type NumeralStyle = "subtractive" | "additive";
export type ReferenceDay = "kal" | "non" | "id";

export interface RomanDateOptions {
  macrons?: boolean;
  grammar?: boolean;
  /** Count years from the founding of Rome (A.V.C.) or from the Common Era (A.D.). */
  yearCounting: YearCounting;
  /** Subtractive (IV, IX) or additive (IIII, VIIII) Roman numerals. */
  numerals: NumeralStyle;
  /** Convert a Gregorian date to Julian before counting (a 10 to 13 day shift). */
  gregorianShift: boolean;
}

export const DEFAULT_OPTIONS: RomanDateOptions = {
  yearCounting: "auc",
  numerals: "subtractive",
  gregorianShift: false,
};

/** Civil date: no year zero, negative years are BCE. */
export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

interface AstroDate {
  a: number;
  m: number;
  j: number;
}

export class RomanDateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RomanDateError";
  }
}

/* ------------------------------------------------------------------ */
/* Limits and calendar                                                 */
/* ------------------------------------------------------------------ */

/** 753 BCE (year 1 ab Urbe condita), as an astronomical year. */
export const ASTRO_YEAR_MIN = -752;
export const ASTRO_YEAR_MAX = 3000;
/** Julian day number of 15 October 1582 (the first Gregorian day). */
const JDN_GREGORIAN_START = 2299161;

export const civilToAstro = (year: number): number => (year < 0 ? year + 1 : year);
export const astroToCivil = (a: number): number => (a <= 0 ? a - 1 : a);

const isLeapJulian = (a: number) => ((a % 4) + 4) % 4 === 0;
const isLeapGregorian = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

export function monthLength(a: number, m: number, julian: boolean): number {
  if (m === 2) return (julian ? isLeapJulian(a) : isLeapGregorian(a)) ? 29 : 28;
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/** Julian day number of a Gregorian or Julian date (astronomical year). */
export function jdn(a: number, m: number, j: number, julian: boolean): number {
  const k = Math.floor((14 - m) / 12);
  const y = a + 4800 - k;
  const mm = m + 12 * k - 3;
  const n = j + Math.floor((153 * mm + 2) / 5) + 365 * y + Math.floor(y / 4);
  return julian ? n - 32083 : n - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

function jdnToJulian(n: number): AstroDate {
  const c = n + 32082;
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    j: e - Math.floor((153 * m + 2) / 5) + 1,
    m: m + 3 - 12 * Math.floor(m / 10),
    a: d - 4800 + Math.floor(m / 10),
  };
}

function jdnToGregorian(n: number): AstroDate {
  const a0 = n + 32044;
  const b = Math.floor((4 * a0 + 3) / 146097);
  const c = a0 - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    j: e - Math.floor((153 * m + 2) / 5) + 1,
    m: m + 3 - 12 * Math.floor(m / 10),
    a: 100 * b + d - 4800 + Math.floor(m / 10),
  };
}

/** Whether a date (astronomical year) falls in the Gregorian period. */
const isGregorianPeriod = (a: number, m: number, j: number) => a * 10000 + m * 100 + j >= 15821015;

/* ------------------------------------------------------------------ */
/* Chiffres romains                                                     */
/* ------------------------------------------------------------------ */

const SUBTRACTIVE: [number, string][] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];
const ADDITIVE: [number, string][] = [
  [1000, "M"],
  [500, "D"],
  [100, "C"],
  [50, "L"],
  [10, "X"],
  [5, "V"],
  [1, "I"],
];

export function toRomanNumeral(n: number, style: NumeralStyle = "subtractive"): string {
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000) throw new RomanDateError("Roman numeral out of range.");
  let rest = n;
  let s = "";
  for (const [value, symbol] of style === "additive" ? ADDITIVE : SUBTRACTIVE) {
    while (rest >= value) {
      s += symbol;
      rest -= value;
    }
  }
  return s;
}

const ROMAN_VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

/** Parse a subtractive or additive Roman numeral (IIII and VIIII accepted). `undefined` if invalid. */
export function parseRomanNumeral(text: string): number | undefined {
  const s = text.toUpperCase().replace(/J/g, "I");
  if (!/^[IVXLCDM]+$/.test(s)) return undefined;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN_VALUES[s[i]];
    const next = ROMAN_VALUES[s[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  if (total < 1 || total > 10000) return undefined;
  // Accept only spellings that round-trip exactly in one of the two styles.
  if (toRomanNumeral(total, "subtractive") === s || toRomanNumeral(total, "additive") === s) return total;
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Latin vocabulary                                                     */
/* ------------------------------------------------------------------ */

const ORDINALS: Record<number, string> = {
  3: "tertium",
  4: "quartum",
  5: "quintum",
  6: "sextum",
  7: "septimum",
  8: "octavum",
  9: "nonum",
  10: "decimum",
  11: "undecimum",
  12: "duodecimum",
  13: "tertium decimum",
  14: "quartum decimum",
  15: "quintum decimum",
  16: "sextum decimum",
  17: "septimum decimum",
  18: "duodevicesimum",
  19: "undevicesimum",
};

/** [ablative plural, accusative plural, epigraphic abbreviation] */
const MONTH_FORMS: [string, string, string][] = [
  ["Ianuariis", "Ianuarias", "Ian."],
  ["Februariis", "Februarias", "Feb."],
  ["Martiis", "Martias", "Mart."],
  ["Aprilibus", "Apriles", "Apr."],
  ["Maiis", "Maias", "Mai."],
  ["Iuniis", "Iunias", "Iun."],
  ["Iuliis", "Iulias", "Iul."],
  ["Augustis", "Augustas", "Aug."],
  ["Septembribus", "Septembres", "Sept."],
  ["Octobribus", "Octobres", "Oct."],
  ["Novembribus", "Novembres", "Nov."],
  ["Decembribus", "Decembres", "Dec."],
];
const QUINCTILIS: [string, string, string] = ["Quinctilibus", "Quinctiles", "Quinct."];
const SEXTILIS: [string, string, string] = ["Sextilibus", "Sextiles", "Sext."];

type OldMonthName = "" | "quinct" | "sext";

const oldMonthName = (m: number, a: number): OldMonthName => {
  if (m === 7 && a < -43) return "quinct";
  if (m === 8 && a < -7) return "sext";
  return "";
};

const monthForms = (m: number, a: number) => {
  const old = oldMonthName(m, a);
  if (old === "quinct") return QUINCTILIS;
  if (old === "sext") return SEXTILIS;
  return MONTH_FORMS[m - 1];
};

export const LATIN_WEEKDAYS = [
  "dies Solis",
  "dies Lunae",
  "dies Martis",
  "dies Mercurii",
  "dies Iovis",
  "dies Veneris",
  "dies Saturni",
];
const LATIN_WEEKDAYS_ABBR = ["SOL.", "LVN.", "MART.", "MERC.", "IOV.", "VEN.", "SAT."];
export const ENGLISH_WEEKDAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
export const ENGLISH_MONTHS =
  "January February March April May June July August September October November December".split(" ");
/** Epigraphic capitals: U is written V. */
export const epigraphicCapitals = (t: string) => t.toUpperCase().replace(/U/g, "V");

/** Civil day, month, and year, optionally prefixed by the weekday. */
export function formatCivilDate(date: CivilDate, withWeekday = false): string {
  return (
    (withWeekday ? ENGLISH_WEEKDAYS[weekdayOf(date)] + ", " : "") +
    date.day +
    " " +
    ENGLISH_MONTHS[date.month - 1] +
    " " +
    (date.year < 0 ? -date.year + " BCE" : date.year)
  );
}

/** Weekday (0 = Sunday) of a civil date. */
export function weekdayOf(date: CivilDate): number {
  const a = civilToAstro(date.year);
  return (jdn(a, date.month, date.day, !isGregorianPeriod(a, date.month, date.day)) + 1) % 7;
}

/* ------------------------------------------------------------------ */
/* Date julienne -> forme romaine                                       */
/* ------------------------------------------------------------------ */

interface RomanDay {
  type: ReferenceDay;
  /** Inclusive count: 1 = the day itself, 2 = pridie. */
  n: number;
  /** Month of the reference day (1-12). */
  referenceMonth: number;
  bis: boolean;
  /** 24 or 25 February in a leap year: two days that legally count as one. */
  double: boolean;
  oldName: OldMonthName;
  latin: string;
  abbreviated: string;
}

function romanDay(a: number, m: number, j: number, numerals: NumeralStyle): RomanDay {
  const nones = m === 3 || m === 5 || m === 7 || m === 10 ? 7 : 5;
  const ides = nones + 8;
  const length = monthLength(a, m, true);
  const f = monthForms(m, a);
  const base = { bis: false, double: false, n: 1, referenceMonth: m, oldName: oldMonthName(m, a) };

  if (j === 1) return { ...base, type: "kal", latin: `Kalendis ${f[0]}`, abbreviated: `Kal. ${f[2]}` };
  if (j === nones) return { ...base, type: "non", latin: `Nonis ${f[0]}`, abbreviated: `Non. ${f[2]}` };
  if (j === ides) return { ...base, type: "id", latin: `Idibus ${f[0]}`, abbreviated: `Id. ${f[2]}` };

  let type: ReferenceDay;
  let n: number;
  let target: string;
  let targetAbbr: string;
  let referenceMonth = m;
  let oldName = base.oldName;
  let double = false;

  if (j < nones) {
    type = "non";
    n = nones - j + 1;
    target = `Nonas ${f[1]}`;
    targetAbbr = `Non. ${f[2]}`;
  } else if (j < ides) {
    type = "id";
    n = ides - j + 1;
    target = `Idus ${f[1]}`;
    targetAbbr = `Id. ${f[2]}`;
  } else {
    type = "kal";
    referenceMonth = m === 12 ? 1 : m + 1;
    const referenceYear = m === 12 ? a + 1 : a;
    oldName = oldMonthName(referenceMonth, referenceYear);
    const fNext = monthForms(referenceMonth, referenceYear);
    target = `Kalendas ${fNext[1]}`;
    targetAbbr = `Kal. ${fNext[2]}`;
    if (m === 2 && length === 29) {
      if (j === 24 || j === 25) double = true;
      if (j === 25) {
        return {
          type,
          n: 6,
          referenceMonth,
          bis: true,
          double,
          oldName,
          latin: `ante diem bis sextum ${target}`,
          abbreviated: `a. d. bis ${toRomanNumeral(6, numerals)} ${targetAbbr}`,
        };
      }
      n = j > 25 ? 31 - j : 30 - j;
    } else {
      n = length - j + 2;
    }
  }

  const common = { type, n, referenceMonth, bis: false, double, oldName };
  if (n === 2) return { ...common, latin: `pridie ${target}`, abbreviated: `prid. ${targetAbbr}` };
  return {
    ...common,
    latin: `ante diem ${ORDINALS[n]} ${target}`,
    abbreviated: `a. d. ${toRomanNumeral(n, numerals)} ${targetAbbr}`,
  };
}

/* ------------------------------------------------------------------ */
/* Full result                                                          */
/* ------------------------------------------------------------------ */

export interface RomanDateResult {
  /** Civil date entered (or recovered), with no year zero. */
  civil: CivilDate;
  /** Julian date actually used for the calculation. */
  julian: CivilDate;
  options: RomanDateOptions;
  /** 0 = Sunday, actual weekday. */
  weekday: number;
  type: ReferenceDay;
  n: number;
  bis: boolean;
  /** Year ab Urbe condita (≤ 0 cannot occur in the supported range). */
  auc: number;
  /** Abbreviated form in normal case: “a. d. XII Kal. Ian.” */
  abbreviated: string;
  /** Full form of the day: “ante diem duodecimum Kalendas Ianuarias” */
  latin: string;
  /** Abbreviated year: “MMDCCLXXIX A.V.C.” or “MMXXVI A.D.” */
  yearAbbreviated: string;
  /** Year in full: “anno MMDCCLXXIX ab Urbe condita” */
  yearLatin: string;
  weekdayLatin: string;
  weekdayLatinAbbreviated: string;
  /** Three lines in epigraphic capitals (weekday, day, year). */
  capitals: [string, string, string];
  /** Three lines in full form. */
  full: [string, string, string];
  /** Translated weekday, reference day, and year. */
  translation: [string, string, string];
  /** Historical notes (adjustment, pre-Julian calendar, and so on). */
  notes: string[];
  /** Text copied by the site's Copy button: capitals, a blank line, the full form. */
  clipboardText: string;
}

function englishTranslation(
  rd: ReturnType<typeof romanDay>,
  weekday: number,
  counting: YearCounting,
  auc: number,
  year: number,
): [string, string, string] {
  const month =
    rd.oldName === "quinct" ? "Quintilis" : rd.oldName === "sext" ? "Sextilis" : ENGLISH_MONTHS[rd.referenceMonth - 1];
  const reference = { kal: "Kalends", non: "Nones", id: "Ides" }[rd.type] + " of " + month;
  const ordinal = rd.n === 3 ? "3rd" : rd.n + "th";
  const day =
    rd.n === 1
      ? reference
      : rd.n === 2
        ? "eve of the " + reference
        : (rd.bis ? "second sixth" : ordinal) + " day before the " + reference;
  return [
    ENGLISH_WEEKDAYS[weekday],
    day,
    counting === "auc" ? `year ${auc} since the founding of Rome` : year <= 0 ? 1 - year + " BCE" : year + " CE",
  ];
}
const quantities = new Map(
  (
    "diēs Sōlis Lūnae Mārtis Mercuriī Iovis Veneris Sāturnī annō Dominī nātum conditā " +
    "Kalendīs Kalendās Nōnīs Nōnās Īdibus Īdūs prīdiē quārtum quīntum octāvum nōnum " +
    "ūndecimum duodecimum duodēvīcēsimum ūndēvīcēsimum Iānuāriīs Iānuāriās Februāriīs Februāriās " +
    "Mārtiīs Mārtiās Aprīlibus Aprīlēs Maiīs Maiās Iūniīs Iūniās Iūliīs Iūliās Augustīs Augustās " +
    "Septembrēs Octōbribus Octōbrēs Novembrēs Decembrēs Quīnctīlibus Quīnctīlēs Sextīlibus Sextīlēs"
  )
    .split(" ")
    .map((word) => [word.normalize("NFD").replace(/\u0304/g, ""), word] as const),
);

function buildResult(civil: CivilDate, jul: AstroDate, realJdn: number, options: RomanDateOptions): RomanDateResult {
  const rd = romanDay(jul.a, jul.m, jul.j, options.numerals);
  const weekday = (realJdn + 1) % 7;
  const auc = jul.a + 753;
  const yearEra = jul.a > 0 ? jul.a : 1 - jul.a;
  const beforeEra = jul.a <= 0;

  let yearAbbreviated: string;
  let yearLatin: string;
  if (options.yearCounting === "ad") {
    const numeral = toRomanNumeral(yearEra, options.numerals);
    yearAbbreviated = `${numeral} ${beforeEra ? "A.C.N." : "A.D."}`;
    yearLatin = beforeEra ? `anno ${numeral} ante Christum natum` : `anno Domini ${numeral}`;
  } else {
    yearAbbreviated = `${toRomanNumeral(auc, options.numerals)} A.V.C.`;
    yearLatin =
      auc >= 1
        ? `anno ${toRomanNumeral(auc, options.numerals)} ab Urbe condita`
        : `anno ${toRomanNumeral(1 - auc, options.numerals)} ante Urbem conditam`;
  }

  const julianCivil: CivilDate = { year: astroToCivil(jul.a), month: jul.m, day: jul.j };
  const civilAstro = civilToAstro(civil.year);
  const gregorianInput = isGregorianPeriod(civilAstro, civil.month, civil.day);
  const gap = gregorianInput ? jdn(civilAstro, civil.month, civil.day, true) - realJdn : 0;

  const notes: string[] = [];
  if (gregorianInput && gap && !options.gregorianShift) {
    notes.push(`Date read as Julian without applying the ${gap}-day Gregorian adjustment.`);
  }
  if (gregorianInput && gap && options.gregorianShift) {
    notes.push(
      `Gregorian ${formatCivilDate(civil)} corresponds to Julian ${formatCivilDate(julianCivil)} (a difference of ${gap} days).`,
    );
  }
  if (!gregorianInput) {
    notes.push(`Dates before 15 October 1582 are read in the Julian calendar.`);
  }
  if (rd.double) {
    notes.push(
      `In leap years the sixth day before the Kalends of March occurs twice (bis sextum). Legally the two days count as one. The second, 25 February, is the extra day (Celsus, Digest 50, 16, 98).`,
    );
  }
  if (jul.a < -44) {
    notes.push(
      `The Julian calendar took effect in 45 BCE. Earlier dates are extrapolated and differ from the Republican calendar.`,
    );
  }
  if (jul.a >= -44 && jul.a < 8) {
    notes.push(
      `From 45 BCE until the early Common Era, the pontiffs initially added a day every three years instead of four. Actual dates may differ by one to three days.`,
    );
  }
  if (jul.a < 1) {
    notes.push(`The planetary week spread in Rome only in the first century CE.`);
  }
  if (options.yearCounting === "ad") {
    notes.push(`Dionysius Exiguus introduced Anno Domini dating in the sixth century, long after ancient Rome.`);
  }

  const capitals: [string, string, string] = [
    `DIES ${LATIN_WEEKDAYS_ABBR[weekday]}`,
    epigraphicCapitals(rd.abbreviated),
    yearAbbreviated,
  ];
  const full: [string, string, string] = [LATIN_WEEKDAYS[weekday], rd.latin, yearLatin];
  if (options.macrons) {
    for (const [i, line] of full.entries()) full[i] = line.replace(/[a-z]+/gi, (word) => quantities.get(word) ?? word);
  }
  if (options.grammar) {
    notes.unshift(
      rd.n === 1
        ? "Ablative plural of time. The date falls on the reference day itself."
        : rd.n === 2
          ? "Prīdiē takes the accusative plural and indicates the preceding day."
          : `Ante diem takes the accusative, as does the reference day. The ordinal agrees with diem. The count includes both dates (${rd.n} days), counting a repeated sixth day only once.`,
    );
  }

  return {
    civil,
    julian: julianCivil,
    options,
    weekday,
    type: rd.type,
    n: rd.n,
    bis: rd.bis,
    auc,
    abbreviated: rd.abbreviated,
    latin: full[1],
    yearAbbreviated,
    yearLatin: full[2],
    weekdayLatin: full[0],
    weekdayLatinAbbreviated: LATIN_WEEKDAYS_ABBR[weekday],
    capitals,
    full,
    translation: englishTranslation(rd, weekday, options.yearCounting, auc, jul.a),
    notes,
    clipboardText: `${capitals.join("\n")}\n\n${full.join("\n")}`,
  };
}

/** Civil date (in the calendar of its time) -> Roman date. */
export function toRomanDate(civil: CivilDate, options: RomanDateOptions = DEFAULT_OPTIONS): RomanDateResult {
  const { year, month, day } = civil;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new RomanDateError("Enter a complete date.");
  }
  if (year === 0) {
    throw new RomanDateError("There is no year zero. 1 BCE is followed by 1 CE.");
  }
  if (month < 1 || month > 12) throw new RomanDateError("Invalid month.");
  const a = civilToAstro(year);
  if (a < ASTRO_YEAR_MIN || a > ASTRO_YEAR_MAX) {
    throw new RomanDateError("Choose a year between 753 BCE and 3000 CE.");
  }
  const key = a * 10000 + month * 100 + day;
  if (key > 15821004 && key < 15821015) {
    throw new RomanDateError("This day was skipped in 1582, when 4 October was followed by 15 October.");
  }
  const gregorian = key >= 15821015;
  if (day < 1 || day > monthLength(a, month, !gregorian)) {
    throw new RomanDateError("This day does not exist in the selected month.");
  }

  const realJdn = jdn(a, month, day, !gregorian);
  const jul: AstroDate = gregorian && !options.gregorianShift ? { a, m: month, j: day } : jdnToJulian(realJdn);
  return buildResult(civil, jul, realJdn, options);
}

/** Today's date (local time zone) as a civil date. */
export function today(now: Date = new Date()): CivilDate {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

/* ------------------------------------------------------------------ */
/* Forme romaine -> date civile                                         */
/* ------------------------------------------------------------------ */

/** Normalize for comparison: lowercase, no accents, u/v and i/j merged. */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/v/g, "u")
    .replace(/j/g, "i");

const ORDINAL_LOOKUP: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (const [n, word] of Object.entries(ORDINALS)) map[fold(word)] = Number(n);
  // Variantes orthographiques courantes
  map[fold("duodevigesimum")] = 18;
  map[fold("undevigesimum")] = 19;
  map[fold("tertium decimum")] = 13;
  map[fold("tertiodecimum")] = 13;
  map[fold("quartodecimum")] = 14;
  map[fold("quintodecimum")] = 15;
  map[fold("sextodecimum")] = 16;
  map[fold("septimodecimum")] = 17;
  return map;
})();

const MONTH_STEMS: [string, number][] = [
  ["quinct", 7],
  ["quint", 7],
  ["sext", 8],
  ["ian", 1],
  ["feb", 2],
  ["mar", 3],
  ["apr", 4],
  ["mai", 5],
  ["iun", 6],
  ["iul", 7],
  ["aug", 8],
  ["sep", 9],
  ["oct", 10],
  ["nou", 11],
  ["dec", 12],
];

function parseMonthWord(word: string): number | undefined {
  const w = fold(word);
  for (const [stem, m] of MONTH_STEMS) if (w.startsWith(stem)) return m;
  return undefined;
}

function parseReferenceWord(word: string): ReferenceDay | undefined {
  const w = fold(word);
  if (/^[kc]al/.test(w)) return "kal";
  if (/^non(is|ae|as|\b|$)/.test(w) || w === "non") return "non";
  if (/^id(ibus|us)?$/.test(w)) return "id";
  return undefined;
}

export interface ParsedRomanDate {
  type: ReferenceDay;
  n: number;
  bis: boolean;
  referenceMonth: number;
  /** Astronomical year of the day, if written. */
  astroYear?: number;
  /** Weekday written in the input (0 = Sunday), if any. */
  writtenWeekday?: number;
}

const WEEKDAY_STEMS: [RegExp, number][] = [
  [/^sol/, 0],
  [/^lun/, 1],
  [/^mart/, 2],
  [/^merc/, 3],
  [/^iou/, 4],
  [/^uen/, 5],
  [/^sat/, 6],
];

/**
 * Parse a Roman date: “a. d. XII Kal. Ian. MMDCCLXXIX A.V.C.”,
 * “ante diem duodecimum Kalendas Ianuarias anno 2779 ab Urbe condita”,
 * “pridie Idus Martias”, “Kalendis Ianuariis 2027 A.D.”, “DIES LVN. ...”.
 */
export function parseRomanDate(source: string, options: RomanDateOptions = DEFAULT_OPTIONS): ParsedRomanDate {
  const raw = source.trim();
  if (!raw) throw new RomanDateError("Enter a Roman date.");

  // Normalize dotted abbreviations before removing punctuation.
  let text = raw
    .replace(/\ba\s*\.\s*d\s*\.?\s*$/i, " ad_era ")
    .replace(/\ba\s*\.?\s*d\s*\.\s*/gi, " ad ")
    .replace(/\bprid\s*\./gi, " pridie ")
    .replace(/\ba\s*\.\s*u\s*\.\s*c\s*\.?/gi, " auc ")
    .replace(/\ba\s*\.\s*v\s*\.\s*c\s*\.?/gi, " auc ")
    .replace(/\ba\s*\.\s*c\s*\.\s*n\s*\.?/gi, " acn ")
    .replace(/[.,;:·]/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  let tokens = text.split(" ");
  const lower = () => tokens.map(fold);

  // Optional leading weekday: “dies Lunae”, “DIES LVN”.
  let writtenWeekday: number | undefined;
  if (fold(tokens[0]) === "dies" && tokens.length > 1) {
    const w = fold(tokens[1]);
    const found = WEEKDAY_STEMS.find(([re]) => re.test(w));
    if (found) {
      writtenWeekday = found[1];
      tokens = tokens.slice(2);
    }
  }
  if (tokens.length === 0) throw new RomanDateError("The Roman date is incomplete.");

  // Find the end of the day part: the first month word.
  let l = lower();
  let i = 0;
  let n = 1;
  let bis = false;

  if (l[0] === "ante" && l[1] === "diem") {
    tokens = ["ad", ...tokens.slice(2)];
    l = lower();
  }
  if (l[0] === "ad") {
    i = 1;
    if (l[i] === "bis") {
      bis = true;
      i++;
    }
    // Number: Roman numeral, Arabic digits, or Latin ordinal (possibly two words).
    const asNumeral = parseRomanNumeral(tokens[i] ?? "");
    if (asNumeral !== undefined && parseReferenceWord(tokens[i + 1] ?? "")) {
      n = asNumeral;
      i += 1;
    } else if (/^\d+$/.test(tokens[i] ?? "")) {
      n = Number(tokens[i]);
      i += 1;
    } else if (ORDINAL_LOOKUP[`${l[i]} ${l[i + 1]}`] !== undefined) {
      n = ORDINAL_LOOKUP[`${l[i]} ${l[i + 1]}`];
      i += 2;
    } else if (ORDINAL_LOOKUP[l[i]] !== undefined) {
      n = ORDINAL_LOOKUP[l[i]];
      i += 1;
    } else {
      throw new RomanDateError(`“${tokens[i] ?? ""}” is neither a Roman numeral nor a recognized Latin ordinal.`);
    }
    if (bis && n !== 6) throw new RomanDateError("Use “bis” only with the sixth day (a. d. bis VI Kal. Mart.).");
    if (n === 2) throw new RomanDateError("Use “pridie” for the preceding day, instead of “ante diem secundum”.");
    if (n < 2 || n > 19) throw new RomanDateError("This inclusive count does not correspond to a Roman date.");
  } else if (l[0] === "pridie") {
    n = 2;
    i = 1;
  }

  const type = parseReferenceWord(tokens[i] ?? "");
  if (!type) {
    throw new RomanDateError(`Expected Kalends, Nones or Ides (Kal., Non., Id.) instead of “${tokens[i] ?? ""}”.`);
  }
  i++;
  const referenceMonth = parseMonthWord(tokens[i] ?? "");
  if (!referenceMonth) throw new RomanDateError(`Unrecognized Latin month “${tokens[i] ?? ""}”.`);
  i++;

  const astroYear = parseYearPart(tokens.slice(i), options);
  return { type, n, bis, referenceMonth, astroYear, writtenWeekday };
}

function parseYearPart(rest: string[], options: RomanDateOptions): number | undefined {
  if (rest.length === 0) return undefined;
  const tokens = rest.slice();
  const second = tokens.findIndex((w) => fold(w) === "dies");
  if (second >= 0) tokens.splice(second);
  const words = tokens.map(fold);
  let counting: YearCounting | undefined;
  let before = false;
  let value: number | undefined;
  let arabic = false;
  function era(mode: YearCounting, negative = false) {
    if (counting !== undefined) throw new RomanDateError("Specify only one era.");
    counting = mode;
    before = negative;
  }
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    const phrase = words.slice(k, k + 3).join(" ");
    if (w === "anno" || w === "an") continue;
    if (phrase === "ab urbe condita" || phrase === "ante urbem conditam" || phrase === "ante christum natum") {
      era(phrase.includes("christum") ? "ad" : "auc", w === "ante");
      k += 2;
    } else if (w === "auc") era("auc");
    else if (["acn", "bce", "bc", "ac"].includes(w)) era("ad", true);
    else if (["domini", "ce", "ad_era", "ad"].includes(w)) era("ad");
    else {
      if (value !== undefined) throw new RomanDateError("Specify only one year.");
      arabic = /^-?\d+$/.test(w);
      value = arabic ? Math.abs(Number(w)) : parseRomanNumeral(tokens[k]);
      if (value === undefined) throw new RomanDateError(`Invalid year — ${tokens[k]}`);
      if (w.startsWith("-")) era("ad", true);
    }
  }
  if (value === undefined) {
    throw new RomanDateError("Enter a year as a number (MMDCCLXXIX, 2779, MMXXVI…).");
  }
  if (value === 0) throw new RomanDateError("There is no year zero.");
  // Without a marker, an Arabic-numeral year is a CE year (“Kal. Ian. 2027”);
  // a Roman-numeral year follows the year reckoning chosen in preferences.
  const mode = counting ?? (arabic ? "ad" : options.yearCounting);
  if (mode === "auc") {
    const auc = before ? 1 - value : value;
    return auc - 753;
  }
  return before ? 1 - value : value;
}

export interface RomanToCivilResult {
  civil: CivilDate;
  julian: CivilDate;
  /** Full result recomputed in the other direction (canonical form). */
  roman: RomanDateResult;
  /** The year was omitted, so the current year was used. */
  yearAssumed: boolean;
  /** The written weekday does not match the date. */
  weekdayMismatch: boolean;
}

/** Roman date -> civil date (Gregorian from 15 October 1582 when the adjustment is on). */
export function fromRomanDate(
  source: string,
  options: RomanDateOptions = DEFAULT_OPTIONS,
  now: Date = new Date(),
): RomanToCivilResult {
  const parsed = parseRomanDate(source, options);
  const yearAssumed = parsed.astroYear === undefined;
  const a = parsed.astroYear ?? currentJulianAstroYear(now, options);
  if (a < ASTRO_YEAR_MIN || a > ASTRO_YEAR_MAX) {
    throw new RomanDateError("Choose a year between 753 BCE (I A.V.C.) and 3000 CE.");
  }

  const jul = julianDayFromRoman(parsed, a);
  const realJdn = jdn(jul.a, jul.m, jul.j, true);

  let civilAstro: AstroDate;
  if (options.gregorianShift) {
    civilAstro = realJdn >= JDN_GREGORIAN_START ? jdnToGregorian(realJdn) : jul;
  } else {
    civilAstro = jul;
    if (isGregorianPeriod(jul.a, jul.m, jul.j) && jul.j > monthLength(jul.a, jul.m, false)) {
      throw new RomanDateError(
        `${jul.j} ${ENGLISH_MONTHS[jul.m - 1]} ${jul.a} exists only in the Julian calendar. Enable Gregorian adjustment.`,
      );
    }
    const key = jul.a * 10000 + jul.m * 100 + jul.j;
    if (key > 15821004 && key < 15821015) {
      throw new RomanDateError("This day was skipped in 1582, when 4 October was followed by 15 October.");
    }
  }
  const civil: CivilDate = { year: astroToCivil(civilAstro.a), month: civilAstro.m, day: civilAstro.j };
  const roman = toRomanDate(civil, options);
  return {
    civil,
    julian: { year: astroToCivil(jul.a), month: jul.m, day: jul.j },
    roman,
    yearAssumed,
    weekdayMismatch: parsed.writtenWeekday !== undefined && parsed.writtenWeekday !== roman.weekday,
  };
}

function currentJulianAstroYear(now: Date, options: RomanDateOptions): number {
  const t = today(now);
  if (!options.gregorianShift) return t.year;
  return jdnToJulian(jdn(t.year, t.month, t.day, false)).a;
}

function julianDayFromRoman(p: ParsedRomanDate, a: number): AstroDate {
  const mc = p.referenceMonth;
  const nones = mc === 3 || mc === 5 || mc === 7 || mc === 10 ? 7 : 5;
  const ides = nones + 8;
  let result: AstroDate;

  if (p.type === "kal") {
    if (p.n === 1) {
      result = { a, m: mc, j: 1 };
    } else {
      // Days counted toward the Kalends belong to the previous month.
      const m = mc === 1 ? 12 : mc - 1;
      const length = monthLength(a, m, true);
      let j: number;
      if (m === 2 && length === 29) {
        j = p.bis ? 25 : p.n <= 5 ? 31 - p.n : 30 - p.n;
      } else {
        if (p.bis) {
          throw new RomanDateError("“Bis sextum” is valid only before the Kalends of March in a leap year.");
        }
        j = length - p.n + 2;
      }
      const prevNones = m === 3 || m === 5 || m === 7 || m === 10 ? 7 : 5;
      if (j <= prevNones + 8) throw new RomanDateError("This count goes past the preceding Ides.");
      result = { a, m, j };
    }
  } else {
    if (p.bis) throw new RomanDateError("Use “bis” only with the Kalends of March.");
    const anchor = p.type === "non" ? nones : ides;
    const j = anchor - p.n + 1;
    const floor = p.type === "non" ? 1 : nones;
    if (j <= floor) {
      throw new RomanDateError(
        p.type === "non" ? "This count goes past the preceding Kalends." : "This count goes past the preceding Nones.",
      );
    }
    result = { a, m: mc, j };
  }

  // Round-trip check: the canonical form must give the same result.
  const check = romanDay(result.a, result.m, result.j, "subtractive");
  if (check.type !== p.type || check.n !== p.n || check.bis !== p.bis || check.referenceMonth !== p.referenceMonth) {
    throw new RomanDateError("This expression does not describe a valid Roman date.");
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Free-form modern date input                                         */
/* ------------------------------------------------------------------ */

const MONTH_NAMES_INPUT: [RegExp, number][] = [
  [/^jan/, 1],
  [/^feb/, 2],
  [/^mar/, 3],
  [/^apr/, 4],
  [/^may$/, 5],
  [/^jun/, 6],
  [/^jul/, 7],
  [/^aug/, 8],
  [/^sep/, 9],
  [/^oct/, 10],
  [/^nov/, 11],
  [/^dec/, 12],
];

const plainFold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Parse a free-form modern date: “today”, “tomorrow”, “21/12/2026”, “2026-12-21”,
 * “21 December 2026”, “1 April”, “21 April 753 BCE”, “21 April -753”, “21 April 1 A.V.C.”.
 * Without a year, the current year is used.
 */
export function parseCivilDate(source: string, now: Date = new Date()): CivilDate {
  const s = plainFold(source.trim()).replace(/\s+/g, " ");
  if (!s || /^(today|hodie|now)$/.test(s)) return today(now);
  if (/^(tomorrow|cras)$/.test(s)) return today(addDays(now, 1));
  if (/^(yesterday|heri)$/.test(s)) return today(addDays(now, -1));
  if (/^day after tomorrow$/.test(s)) return today(addDays(now, 2));
  if (/^day before yesterday$/.test(s)) return today(addDays(now, -2));

  // Era markers
  let body = s;
  let era: "bce" | "auc" | null = null;
  const bce = /\s*(b\.?\s*c\.?\s*e\.?|b\.?\s*c\.?|a\.?\s*c\.?\s*n\.?)$/;
  const auc = /\s*(a\.?\s*u\.?\s*c\.?|a\.?\s*v\.?\s*c\.?|ab urbe condita)$/;
  const ce = /\s*(a\.?\s*d\.?|c\.?\s*e\.?)$/;
  if (bce.test(body)) {
    era = "bce";
    body = body.replace(bce, "");
  } else if (auc.test(body)) {
    era = "auc";
    body = body.replace(auc, "");
  } else if (ce.test(body)) {
    body = body.replace(ce, "");
  }
  body = body.trim();

  // Negative extended ISO years and astronomical year zero.
  const extended = body.match(/^(-\d{6}|0000)-(\d{2})-(\d{2})$/);
  if (extended && !era) {
    const [, y, m, d] = extended.map(Number);
    if (y < -753 || m < 1 || m > 12 || d < 1 || d > monthLength(y, m, false))
      throw new RomanDateError("Invalid ISO date.");
    const jul = jdnToJulian(jdn(y, m, d, false));
    return { year: astroToCivil(jul.a), month: jul.m, day: jul.j };
  }
  let day: number | undefined;
  let month: number | undefined;
  let yearText: string | undefined;

  if (/^\d{1,2}-\d{1,2}-\d{1,2}$/.test(body)) throw new RomanDateError("Ambiguous date. Use DD/MM/YYYY or YYYY-MM-DD.");
  let m: RegExpMatchArray | null;
  if ((m = body.match(/^(-?\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    yearText = m[1];
    month = Number(m[2]);
    day = Number(m[3]);
  } else if ((m = body.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](-?\d{1,4}))?$/))) {
    day = Number(m[1]);
    month = Number(m[2]);
    yearText = m[3];
  } else if ((m = body.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?(?:\s+(-?\d{1,4}))?$/))) {
    day = Number(m[1]);
    const word = m[2];
    month = MONTH_NAMES_INPUT.find(([re]) => re.test(word))?.[1];
    yearText = m[3];
  } else if ((m = body.match(/^([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(-?\d{1,4}))?$/))) {
    const word = m[1];
    month = MONTH_NAMES_INPUT.find(([re]) => re.test(word))?.[1];
    day = Number(m[2]);
    yearText = m[3];
  }

  if (!day || !month) {
    throw new RomanDateError("Enter a date such as “21 December 2026”, “21/12/2026”, “21 April 753 BCE” or “today”.");
  }

  let year: number;
  if (yearText === undefined) {
    if (era) throw new RomanDateError("Specify the year.");
    year = now.getFullYear();
  } else {
    const value = Number(yearText);
    if (value === 0) {
      throw new RomanDateError("There is no year zero. 1 BCE is followed by 1 CE.");
    }
    if (era === "bce") {
      if (value < 0) throw new RomanDateError("Use either a negative year or BCE.");
      year = -value;
    } else if (era === "auc") {
      if (value < 1) throw new RomanDateError("A.V.C. years start at 1.");
      year = astroToCivil(value - 753);
    } else {
      year = value;
    }
  }
  return { year, month, day };
}

/** Read raw Raycast preferences. */
export function optionsFrom(prefs: {
  macrons?: boolean;
  grammar?: boolean;
  yearCounting?: string;
  numerals?: string;
  gregorianShift?: boolean;
}): RomanDateOptions {
  return {
    yearCounting: prefs.yearCounting === "ad" ? "ad" : "auc",
    numerals: prefs.numerals === "additive" ? "additive" : "subtractive",
    gregorianShift: !!prefs.gregorianShift,
    macrons: !!prefs.macrons,
    grammar: !!prefs.grammar,
  };
}

// Proleptic ISO with astronomical years. Civil input keeps its own calendar.
export function isoDate(date: CivilDate): string {
  const a = civilToAstro(date.year);
  const { a: y, m, j } = jdnToGregorian(jdn(a, date.month, date.day, !isGregorianPeriod(a, date.month, date.day)));
  return (
    (y < 0 ? "-" : "") +
    String(Math.abs(y)).padStart(y < 0 ? 6 : 4, "0") +
    "-" +
    String(m).padStart(2, "0") +
    "-" +
    String(j).padStart(2, "0")
  );
}
