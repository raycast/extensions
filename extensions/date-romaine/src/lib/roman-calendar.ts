/**
 * Moteur de la date romaine.
 *
 * Conventions reprises du calculateur de nunc.ch (nunc-dies-romanus v0.7.0) :
 * - les années internes sont astronomiques (1 av. J.-C. = 0, 2 av. J.-C. = -1) ;
 *   les années « civiles » exposées à l'utilisateur n'ont pas d'an zéro (-753 = 753 av. J.-C.) ;
 * - la date saisie est lue dans le calendrier civil de l'époque : grégorien à partir
 *   du 15 octobre 1582, julien avant ;
 * - la forme romaine se calcule toujours dans le calendrier julien ; l'option
 *   « décalage grégorien » décide si une date grégorienne est d'abord convertie
 *   en julien (oui) ou lue telle quelle (non, valeur par défaut du site) ;
 * - année bissextile selon Celse (Digeste 50, 16, 98) : 24 février = a. d. VI,
 *   25 février = a. d. bis VI Kal. Mart. ;
 * - Quinctilis devient Iulius en 44 av. J.-C., Sextilis devient Augustus en 8 av. J.-C. ;
 * - l'année affichée (A.V.C. ou A.D.) est celle du jour lui-même, pas celle des Kalendes visées.
 */

export type YearCounting = "auc" | "ad";
export type NumeralStyle = "subtractive" | "additive";
export type ReferenceDay = "kal" | "non" | "id";

export type Language = "en" | "fr";
export interface RomanDateOptions {
  language?: Language;
  macrons?: boolean;
  grammar?: boolean;
  /** Compter les années depuis la fondation de Rome (A.V.C.) ou depuis notre ère (A.D.). */
  yearCounting: YearCounting;
  /** Chiffres romains soustractifs (IV, IX) ou additifs (IIII, VIIII). */
  numerals: NumeralStyle;
  /** Convertir une date grégorienne en julien avant le calcul (décalage de 10 à 13 jours). */
  gregorianShift: boolean;
}

export const DEFAULT_OPTIONS: RomanDateOptions = {
  yearCounting: "auc",
  numerals: "subtractive",
  gregorianShift: false,
};

/** Date civile : année sans zéro, négative avant notre ère. */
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
  readonly english: string;
  constructor(message: string, english: string) {
    super(message);
    this.english = english;
    this.name = "RomanDateError";
  }
}

/* ------------------------------------------------------------------ */
/* Limites et calendrier                                                */
/* ------------------------------------------------------------------ */

/** 753 av. J.-C. (an 1 ab Urbe condita), en année astronomique. */
export const ASTRO_YEAR_MIN = -752;
export const ASTRO_YEAR_MAX = 3000;
/** Numéro de jour julien du 15 octobre 1582 (premier jour grégorien). */
const JDN_GREGORIAN_START = 2299161;

export const civilToAstro = (year: number): number => (year < 0 ? year + 1 : year);
export const astroToCivil = (a: number): number => (a <= 0 ? a - 1 : a);

const isLeapJulian = (a: number) => ((a % 4) + 4) % 4 === 0;
const isLeapGregorian = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

export function monthLength(a: number, m: number, julian: boolean): number {
  if (m === 2) return (julian ? isLeapJulian(a) : isLeapGregorian(a)) ? 29 : 28;
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/** Numéro de jour julien depuis une date grégorienne ou julienne (année astronomique). */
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

/** Une date (année astronomique) est-elle dans la période grégorienne ? */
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
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000)
    throw new RomanDateError("Nombre romain hors limites.", "Roman numeral out of range.");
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

/** Lit un chiffre romain, soustractif ou additif (IIII, VIIII acceptés). `undefined` si invalide. */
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
  // N'accepter que les écritures qui se relisent à l'identique dans l'un des deux styles.
  if (toRomanNumeral(total, "subtractive") === s || toRomanNumeral(total, "additive") === s) return total;
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Vocabulaire latin et français                                        */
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

/** [ablatif pluriel, accusatif pluriel, abréviation épigraphique] */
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
export const FRENCH_WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export const FRENCH_MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
const FRENCH_MONTHS_OF = [
  "de janvier",
  "de février",
  "de mars",
  "d'avril",
  "de mai",
  "de juin",
  "de juillet",
  "d'août",
  "de septembre",
  "d'octobre",
  "de novembre",
  "de décembre",
];
const FRENCH_REFERENCES: Record<ReferenceDay, string> = { kal: "calendes", non: "nones", id: "ides" };

/** Capitales épigraphiques : U s'écrit V. */
export const epigraphicCapitals = (t: string) => t.toUpperCase().replace(/U/g, "V");

/** « 21 décembre 2026 », « 1er janvier 753 avant notre ère ». */
export function formatCivilDate(date: CivilDate, withWeekday = false, language: Language = "fr"): string {
  if (language === "en")
    return (
      (withWeekday ? ENGLISH_WEEKDAYS[weekdayOf(date)] + ", " : "") +
      date.day +
      " " +
      ENGLISH_MONTHS[date.month - 1] +
      " " +
      (date.year < 0 ? -date.year + " BCE" : date.year)
    );
  const day = date.day === 1 ? "1er" : String(date.day);
  const year = date.year < 0 ? `${-date.year} avant notre ère` : String(date.year);
  const text = `${day} ${FRENCH_MONTHS[date.month - 1]} ${year}`;
  if (!withWeekday) return text;
  return `${FRENCH_WEEKDAYS[weekdayOf(date)]} ${text}`;
}

/** Jour de la semaine (0 = dimanche) d'une date civile. */
export function weekdayOf(date: CivilDate): number {
  const a = civilToAstro(date.year);
  return (jdn(a, date.month, date.day, !isGregorianPeriod(a, date.month, date.day)) + 1) % 7;
}

/* ------------------------------------------------------------------ */
/* Date julienne -> forme romaine                                       */
/* ------------------------------------------------------------------ */

interface RomanDay {
  type: ReferenceDay;
  /** Rang inclusif : 1 = le jour même, 2 = pridie. */
  n: number;
  /** Mois du jour de référence (1-12). */
  referenceMonth: number;
  bis: boolean;
  /** 24 ou 25 février d'une année bissextile : deux jours qui n'en font qu'un en droit. */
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
/* Résultat complet                                                     */
/* ------------------------------------------------------------------ */

export interface RomanDateResult {
  /** Date civile saisie (ou retrouvée), sans an zéro. */
  civil: CivilDate;
  /** Date julienne effectivement utilisée pour le calcul. */
  julian: CivilDate;
  options: RomanDateOptions;
  /** 0 = dimanche, jour réel. */
  weekday: number;
  type: ReferenceDay;
  n: number;
  bis: boolean;
  /** Année ab Urbe condita (peut être ≤ 0 : impossible dans la plage prise en charge). */
  auc: number;
  /** Forme abrégée en casse ordinaire : « a. d. XII Kal. Ian. ». */
  abbreviated: string;
  /** Forme complète du jour : « ante diem duodecimum Kalendas Ianuarias ». */
  latin: string;
  /** Année abrégée : « MMDCCLXXIX A.V.C. » ou « MMXXVI A.D. ». */
  yearAbbreviated: string;
  /** Année en toutes lettres : « anno MMDCCLXXIX ab Urbe condita ». */
  yearLatin: string;
  weekdayLatin: string;
  weekdayLatinAbbreviated: string;
  /** Trois lignes en capitales épigraphiques (jour de la semaine, jour, année). */
  capitals: [string, string, string];
  /** Trois lignes en forme complète. */
  full: [string, string, string];
  /** Trois lignes de traduction française. */
  translation: [string, string, string];
  french: [string, string, string];
  /** Remarques historiques (décalage, calendrier pré-julien, etc.). */
  notes: string[];
  /** Bloc copié par le bouton « Copier » du site : capitales, ligne vide, forme complète. */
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
function frenchOrdinal(n: number) {
  return `${n}e`;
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
  let yearFrench: string;
  if (options.yearCounting === "ad") {
    const numeral = toRomanNumeral(yearEra, options.numerals);
    yearAbbreviated = `${numeral} ${beforeEra ? "A.C.N." : "A.D."}`;
    yearLatin = beforeEra ? `anno ${numeral} ante Christum natum` : `anno Domini ${numeral}`;
    yearFrench = beforeEra ? `an ${yearEra} avant notre ère` : `an ${yearEra} de notre ère`;
  } else {
    yearAbbreviated = `${toRomanNumeral(auc, options.numerals)} A.V.C.`;
    yearLatin =
      auc >= 1
        ? `anno ${toRomanNumeral(auc, options.numerals)} ab Urbe condita`
        : `anno ${toRomanNumeral(1 - auc, options.numerals)} ante Urbem conditam`;
    yearFrench = `an ${auc} depuis la fondation de Rome`;
  }

  const monthFr =
    rd.oldName === "quinct"
      ? "de quintilis"
      : rd.oldName === "sext"
        ? "de sextilis"
        : FRENCH_MONTHS_OF[rd.referenceMonth - 1];
  const ref = FRENCH_REFERENCES[rd.type];
  const dayFrench = rd.bis
    ? `second ${frenchOrdinal(rd.n)} jour avant les ${ref} ${monthFr}`
    : rd.n === 1
      ? `${ref} ${monthFr}`
      : rd.n === 2
        ? `veille des ${ref} ${monthFr}`
        : `${frenchOrdinal(rd.n)} jour avant les ${ref} ${monthFr}`;

  const julianCivil: CivilDate = { year: astroToCivil(jul.a), month: jul.m, day: jul.j };
  const civilAstro = civilToAstro(civil.year);
  const gregorianInput = isGregorianPeriod(civilAstro, civil.month, civil.day);
  const gap = gregorianInput ? jdn(civilAstro, civil.month, civil.day, true) - realJdn : 0;

  const english = options.language === "en";
  const notes: string[] = [];
  if (gregorianInput && gap && !options.gregorianShift) {
    notes.push(
      english
        ? `Date read as Julian without applying the ${gap}-day Gregorian adjustment.`
        : `Date lue telle quelle dans le calendrier julien, sans le décalage de ${gap} jours avec le calendrier grégorien.`,
    );
  }
  if (gregorianInput && gap && options.gregorianShift) {
    notes.push(
      english
        ? `Gregorian ${formatCivilDate(civil, false, "en")} corresponds to Julian ${formatCivilDate(julianCivil, false, "en")} (a difference of ${gap} days).`
        : `Le ${formatCivilDate(civil)} du calendrier grégorien correspond au ${formatCivilDate(julianCivil)} du calendrier julien (écart de ${gap} jours).`,
    );
  }
  if (!gregorianInput) {
    notes.push(
      english
        ? `Dates before 15 October 1582 are read in the Julian calendar.`
        : "Avant le 15 octobre 1582, la date est lue dans le calendrier julien, alors en usage.",
    );
  }
  if (rd.double) {
    notes.push(
      english
        ? `In leap years the sixth day before the Kalends of March occurs twice (bis sextum). Legally the two days count as one. The second, 25 February, is the extra day (Celsus, Digest 50, 16, 98).`
        : "Années bissextiles : le sixième jour avant les Kalendes de mars est compté deux fois (bis sextum). Les deux jours n'en font qu'un en droit, mais c'est le second, le 25 février, qui est intercalé (Celse, Digeste 50, 16, 98 : posterior dies intercalatur, non prior).",
    );
  }
  if (jul.a < -44) {
    notes.push(
      english
        ? `The Julian calendar took effect in 45 BCE. Earlier dates are extrapolated and differ from the Republican calendar.`
        : "Le calendrier julien n'entre en vigueur qu'en 45 avant notre ère. Pour une date antérieure, le calcul prolonge le calendrier julien ; le calendrier républicain de l'époque donnait une autre date.",
    );
  }
  if (jul.a >= -44 && jul.a < 8) {
    notes.push(
      english
        ? `From 45 BCE until the early Common Era, the pontiffs initially added a day every three years instead of four. Actual dates may differ by one to three days.`
        : "Entre 45 avant notre ère et le début de notre ère, les pontifes ont d'abord intercalé un jour tous les trois ans au lieu de quatre. La date réelle peut différer d'un à trois jours.",
    );
  }
  if (jul.a < 1) {
    notes.push(
      english
        ? `The planetary week spread in Rome only in the first century CE.`
        : "La semaine planétaire ne se répand à Rome qu'au Ier siècle de notre ère.",
    );
  }
  if (options.yearCounting === "ad") {
    notes.push(
      english
        ? `Dionysius Exiguus introduced Anno Domini dating in the sixth century, long after ancient Rome.`
        : "Le comput Anno Domini a été établi par Denys le Petit au VIe siècle ; les Romains de l'Antiquité ne l'utilisaient pas.",
    );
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
      english
        ? rd.n === 1
          ? "Ablative plural of time. The date falls on the reference day itself."
          : rd.n === 2
            ? "Prīdiē takes the accusative plural and indicates the preceding day."
            : `Ante diem takes the accusative, as does the reference day. The ordinal agrees with diem. The count includes both dates (${rd.n} days), counting a repeated sixth day only once.`
        : rd.n === 1
          ? "Ablatif pluriel de temps. La date tombe sur le repère lui-même."
          : rd.n === 2
            ? "Prīdiē suivi de l’accusatif pluriel indique la veille du repère."
            : "Ante diem et le repère se construisent ici avec l’accusatif. L’ordinal s’accorde avec diem. " +
              "Le décompte inclut le jour de départ et le repère (" +
              rd.n +
              " jours, avec le sixième compté une seule fois en cas de doublement).",
    );
  }
  const french: [string, string, string] = [FRENCH_WEEKDAYS[weekday], dayFrench, yearFrench];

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
    french,
    translation: english ? englishTranslation(rd, weekday, options.yearCounting, auc, jul.a) : french,
    notes,
    clipboardText: `${capitals.join("\n")}\n\n${full.join("\n")}`,
  };
}

/** Date civile (calendrier de l'époque) -> date romaine. */
export function toRomanDate(civil: CivilDate, options: RomanDateOptions = DEFAULT_OPTIONS): RomanDateResult {
  const { year, month, day } = civil;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new RomanDateError("Entre une date complète.", "Enter a complete date.");
  }
  if (year === 0) {
    throw new RomanDateError(
      "Il n'y a pas d'année 0 : l'an 1 avant notre ère précède directement l'an 1 de notre ère.",
      "There is no year zero. 1 BCE is followed by 1 CE.",
    );
  }
  if (month < 1 || month > 12) throw new RomanDateError("Ce mois n'existe pas.", "Invalid month.");
  const a = civilToAstro(year);
  if (a < ASTRO_YEAR_MIN || a > ASTRO_YEAR_MAX) {
    throw new RomanDateError(
      "Choisis une année entre 753 avant notre ère et 3000 de notre ère.",
      "Choose a year between 753 BCE and 3000 CE.",
    );
  }
  const key = a * 10000 + month * 100 + day;
  if (key > 15821004 && key < 15821015) {
    throw new RomanDateError(
      "Ce jour n'existe pas : en 1582, on est passé directement du 4 au 15 octobre.",
      "This day was skipped in 1582, when 4 October was followed by 15 October.",
    );
  }
  const gregorian = key >= 15821015;
  if (day < 1 || day > monthLength(a, month, !gregorian)) {
    throw new RomanDateError("Ce jour n'existe pas dans ce mois.", "This day does not exist in the selected month.");
  }

  const realJdn = jdn(a, month, day, !gregorian);
  const jul: AstroDate = gregorian && !options.gregorianShift ? { a, m: month, j: day } : jdnToJulian(realJdn);
  return buildResult(civil, jul, realJdn, options);
}

/** Date du jour (fuseau local) au format civil. */
export function today(now: Date = new Date()): CivilDate {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

/* ------------------------------------------------------------------ */
/* Forme romaine -> date civile                                         */
/* ------------------------------------------------------------------ */

/** Normalise pour comparer : minuscules, sans accents, u/v et i/j confondus. */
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
  /** Année astronomique du jour, si elle a été écrite. */
  astroYear?: number;
  /** Jour de la semaine écrit dans la saisie (0 = dimanche), s'il y en a un. */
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
 * Analyse une date romaine : « a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. »,
 * « ante diem duodecimum Kalendas Ianuarias anno 2779 ab Urbe condita »,
 * « pridie Idus Martias », « Kalendis Ianuariis 2027 A.D. », « DIES LVN. ... ».
 */
export function parseRomanDate(source: string, options: RomanDateOptions = DEFAULT_OPTIONS): ParsedRomanDate {
  const raw = source.trim();
  if (!raw) throw new RomanDateError("Saisis une date romaine.", "Enter a Roman date.");

  // Normalisations des abréviations à points avant de retirer la ponctuation.
  let text = raw
    .replace(/\ba\s*\.\s*d\s*\.?\s*$/i, " ad_era ")
    .replace(/\ba\s*\.?\s*d\s*\.\s*/gi, " ad ")
    .replace(/\bprid\s*\./gi, " pridie ")
    .replace(/\ba\s*\.\s*u\s*\.\s*c\s*\.?/gi, " auc ")
    .replace(/\ba\s*\.\s*v\s*\.\s*c\s*\.?/gi, " auc ")
    .replace(/\ba\s*\.\s*c\s*\.\s*n\s*\.?/gi, " acn ")
    .replace(/\bav\s*\.?\s*j\s*\.?\s*[-‑–]?\s*c\s*\.?/gi, " acn ")
    .replace(/\bavant\s+notre\s+[eè]re\b/gi, " acn ")
    .replace(/\bde\s+notre\s+[eè]re\b/gi, " ad_era ")
    .replace(/[.,;:·]/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  let tokens = text.split(" ");
  const lower = () => tokens.map(fold);

  // Jour de la semaine facultatif en tête : « dies Lunae », « DIES LVN ».
  let writtenWeekday: number | undefined;
  if (fold(tokens[0]) === "dies" && tokens.length > 1) {
    const w = fold(tokens[1]);
    const found = WEEKDAY_STEMS.find(([re]) => re.test(w));
    if (found) {
      writtenWeekday = found[1];
      tokens = tokens.slice(2);
    }
  }
  if (tokens.length === 0) throw new RomanDateError("La date romaine est incomplète.", "The Roman date is incomplete.");

  // Repérer la fin de la partie « jour » : le premier mot de mois.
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
    // Nombre : chiffre romain, chiffres arabes ou ordinal latin (éventuellement en deux mots).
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
      throw new RomanDateError(
        `« ${tokens[i] ?? ""} » n'est ni un chiffre romain ni un ordinal latin reconnu.`,
        `“${tokens[i] ?? ""}” is neither a Roman numeral nor a recognized Latin ordinal.`,
      );
    }
    if (bis && n !== 6)
      throw new RomanDateError(
        "« bis » ne s'emploie qu'avec le sixième jour (a. d. bis VI Kal. Mart.).",
        "Use “bis” only with the sixth day (a. d. bis VI Kal. Mart.).",
      );
    if (n === 2)
      throw new RomanDateError(
        "La veille d'un repère s'écrit « pridie », et non « ante diem secundum ».",
        "Use “pridie” for the preceding day, instead of “ante diem secundum”.",
      );
    if (n < 2 || n > 19)
      throw new RomanDateError(
        "Ce compte inclusif ne désigne aucun jour romain possible.",
        "This inclusive count does not correspond to a Roman date.",
      );
  } else if (l[0] === "pridie") {
    n = 2;
    i = 1;
  }

  const type = parseReferenceWord(tokens[i] ?? "");
  if (!type) {
    throw new RomanDateError(
      `« ${tokens[i] ?? ""} » n'est pas une forme des Kalendes, des Nones ou des Ides (Kal., Non., Id.).`,
      `Expected Kalends, Nones or Ides (Kal., Non., Id.) instead of “${tokens[i] ?? ""}”.`,
    );
  }
  i++;
  const referenceMonth = parseMonthWord(tokens[i] ?? "");
  if (!referenceMonth)
    throw new RomanDateError(
      `Le mois latin « ${tokens[i] ?? ""} » n'est pas reconnu.`,
      `Unrecognized Latin month “${tokens[i] ?? ""}”.`,
    );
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
    if (counting !== undefined) throw new RomanDateError("Indique une seule ère.", "Specify only one era.");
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
      if (value !== undefined) throw new RomanDateError("Indique une seule année.", "Specify only one year.");
      arabic = /^-?\d+$/.test(w);
      value = arabic ? Math.abs(Number(w)) : parseRomanNumeral(tokens[k]);
      if (value === undefined)
        throw new RomanDateError("Année incorrecte : " + tokens[k], `Invalid year — ${tokens[k]}`);
      if (w.startsWith("-")) era("ad", true);
    }
  }
  if (value === undefined) {
    throw new RomanDateError(
      "L'année est incomplète : indique un nombre (MMDCCLXXIX, 2779, MMXXVI…).",
      "Enter a year as a number (MMDCCLXXIX, 2779, MMXXVI…).",
    );
  }
  if (value === 0) throw new RomanDateError("Il n'y a pas d'année 0.", "There is no year zero.");
  // Sans marqueur, une année en chiffres arabes est une année de notre ère (« Kal. Ian. 2027 ») ;
  // une année en chiffres romains suit le comput choisi dans les préférences.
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
  /** Résultat complet recalculé dans l'autre sens (forme canonique). */
  roman: RomanDateResult;
  /** L'année n'était pas écrite : celle de la date du jour a été prise. */
  yearAssumed: boolean;
  /** Le jour de la semaine écrit ne correspond pas à la date. */
  weekdayMismatch: boolean;
}

/** Date romaine -> date civile (grégorienne depuis le 15 octobre 1582 si le décalage est activé). */
export function fromRomanDate(
  source: string,
  options: RomanDateOptions = DEFAULT_OPTIONS,
  now: Date = new Date(),
): RomanToCivilResult {
  const parsed = parseRomanDate(source, options);
  const yearAssumed = parsed.astroYear === undefined;
  const a = parsed.astroYear ?? currentJulianAstroYear(now, options);
  if (a < ASTRO_YEAR_MIN || a > ASTRO_YEAR_MAX) {
    throw new RomanDateError(
      "Choisis une année entre 753 avant notre ère (an I A.V.C.) et 3000 de notre ère.",
      "Choose a year between 753 BCE (I A.V.C.) and 3000 CE.",
    );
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
        `Le ${jul.j} ${FRENCH_MONTHS[jul.m - 1]} ${jul.a} existe dans le calendrier julien mais pas dans le grégorien : active le décalage grégorien.`,
        `${jul.j} ${ENGLISH_MONTHS[jul.m - 1]} ${jul.a} exists only in the Julian calendar. Enable Gregorian adjustment.`,
      );
    }
    const key = jul.a * 10000 + jul.m * 100 + jul.j;
    if (key > 15821004 && key < 15821015) {
      throw new RomanDateError(
        "Ce jour n'existe pas : en 1582, on est passé directement du 4 au 15 octobre.",
        "This day was skipped in 1582, when 4 October was followed by 15 October.",
      );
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
      // Jours comptés vers les Kalendes : ils appartiennent au mois précédent.
      const m = mc === 1 ? 12 : mc - 1;
      const length = monthLength(a, m, true);
      let j: number;
      if (m === 2 && length === 29) {
        j = p.bis ? 25 : p.n <= 5 ? 31 - p.n : 30 - p.n;
      } else {
        if (p.bis) {
          throw new RomanDateError(
            "« bis sextum » n'est valide qu'avant les Kalendes de mars d'une année bissextile.",
            "“Bis sextum” is valid only before the Kalends of March in a leap year.",
          );
        }
        j = length - p.n + 2;
      }
      const prevNones = m === 3 || m === 5 || m === 7 || m === 10 ? 7 : 5;
      if (j <= prevNones + 8)
        throw new RomanDateError(
          "Ce compte inclusif dépasse les Ides précédentes.",
          "This count goes past the preceding Ides.",
        );
      result = { a, m, j };
    }
  } else {
    if (p.bis)
      throw new RomanDateError(
        "« bis » ne s'emploie qu'avec les Kalendes de mars.",
        "Use “bis” only with the Kalends of March.",
      );
    const anchor = p.type === "non" ? nones : ides;
    const j = anchor - p.n + 1;
    const floor = p.type === "non" ? 1 : nones;
    if (j <= floor) {
      throw new RomanDateError(
        p.type === "non"
          ? "Ce compte inclusif dépasse les Kalendes précédentes."
          : "Ce compte inclusif dépasse les Nones précédentes.",
        p.type === "non" ? "This count goes past the preceding Kalends." : "This count goes past the preceding Nones.",
      );
    }
    result = { a, m: mc, j };
  }

  // Contrôle par l'aller-retour : la forme canonique doit redonner la même chose.
  const check = romanDay(result.a, result.m, result.j, "subtractive");
  if (check.type !== p.type || check.n !== p.n || check.bis !== p.bis || check.referenceMonth !== p.referenceMonth) {
    throw new RomanDateError(
      "Cette formule ne désigne aucune date romaine cohérente.",
      "This expression does not describe a valid Roman date.",
    );
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Saisie libre d'une date moderne                                      */
/* ------------------------------------------------------------------ */

const MONTH_NAMES_INPUT: [RegExp, number][] = [
  [/^(janv?|january|jan)/, 1],
  [/^(fevr?|feb)/, 2],
  [/^(mars|march|mar)$/, 3],
  [/^(avr|apr)/, 4],
  [/^(mai|may)$/, 5],
  [/^(juin|june|jun)$/, 6],
  [/^(juil|july|jul)/, 7],
  [/^(aout|aug)/, 8],
  [/^(sept?|sep)/, 9],
  [/^oct/, 10],
  [/^nov/, 11],
  [/^(dec)/, 12],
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
 * Lit une date moderne saisie librement : « aujourd'hui », « demain », « 21/12/2026 »,
 * « 2026-12-21 », « 21 décembre 2026 », « 1er avril », « 21 avril 753 av. J.-C. »,
 * « 21 avril -753 », « 21 avril 1 A.V.C. ». Sans année : l'année en cours.
 */
export function parseCivilDate(source: string, now: Date = new Date()): CivilDate {
  const s = plainFold(source.trim()).replace(/\s+/g, " ");
  if (!s || /^(aujourd'?hui|auj|today|hodie|maintenant|now)$/.test(s)) return today(now);
  if (/^(demain|tomorrow|cras)$/.test(s)) return today(addDays(now, 1));
  if (/^(hier|yesterday|heri)$/.test(s)) return today(addDays(now, -1));
  if (/^(apres-demain|day after tomorrow)$/.test(s)) return today(addDays(now, 2));
  if (/^(avant-hier|day before yesterday)$/.test(s)) return today(addDays(now, -2));

  // Marqueurs d'ère
  let body = s;
  let era: "bce" | "auc" | null = null;
  const bce = /\s*(av\.?\s*j\.?\s*[-‑–]?\s*c\.?|avant notre ere|avant j\.?-?c\.?|bc|bce|a\.?c\.?n\.?)$/;
  const auc = /\s*(a\.?\s*u\.?\s*c\.?|a\.?\s*v\.?\s*c\.?|ab urbe condita)$/;
  const ce = /\s*(apr\.?\s*j\.?\s*[-‑–]?\s*c\.?|de notre ere|ad|ce)$/;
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

  // Années ISO étendues négatives et année astronomique zéro.
  const extended = body.match(/^(-\d{6}|0000)-(\d{2})-(\d{2})$/);
  if (extended && !era) {
    const [, y, m, d] = extended.map(Number);
    if (y < -753 || m < 1 || m > 12 || d < 1 || d > monthLength(y, m, false))
      throw new RomanDateError("Date ISO incorrecte.", "Invalid ISO date.");
    const jul = jdnToJulian(jdn(y, m, d, false));
    return { year: astroToCivil(jul.a), month: jul.m, day: jul.j };
  }
  let day: number | undefined;
  let month: number | undefined;
  let yearText: string | undefined;

  if (/^\d{1,2}-\d{1,2}-\d{1,2}$/.test(body))
    throw new RomanDateError(
      "Date ambiguë. Utilise JJ/MM/AAAA ou AAAA-MM-JJ.",
      "Ambiguous date. Use DD/MM/YYYY or YYYY-MM-DD.",
    );
  let m: RegExpMatchArray | null;
  if ((m = body.match(/^(-?\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    yearText = m[1];
    month = Number(m[2]);
    day = Number(m[3]);
  } else if ((m = body.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](-?\d{1,4}))?$/))) {
    day = Number(m[1]);
    month = Number(m[2]);
    yearText = m[3];
  } else if ((m = body.match(/^(\d{1,2})(?:er|e)?\s+([a-z]+)\.?(?:\s+(-?\d{1,4}))?$/))) {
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
    throw new RomanDateError(
      "Saisis une date comme « 21 décembre 2026 », « 21/12/2026 », « 21 avril 753 av. J.-C. » ou « aujourd'hui ».",
      "Enter a date such as “21 December 2026”, “21/12/2026”, “21 April 753 BCE” or “today”.",
    );
  }

  let year: number;
  if (yearText === undefined) {
    if (era) throw new RomanDateError("Indique l'année.", "Specify the year.");
    year = now.getFullYear();
  } else {
    const value = Number(yearText);
    if (value === 0) {
      throw new RomanDateError(
        "Il n'y a pas d'année 0 : l'an 1 avant notre ère précède directement l'an 1 de notre ère.",
        "There is no year zero. 1 BCE is followed by 1 CE.",
      );
    }
    if (era === "bce") {
      if (value < 0)
        throw new RomanDateError(
          "Utilise soit une année négative, soit « av. J.-C. », pas les deux.",
          "Use either a negative year or BCE.",
        );
      year = -value;
    } else if (era === "auc") {
      if (value < 1) throw new RomanDateError("Une année A.V.C. commence à 1.", "A.V.C. years start at 1.");
      year = astroToCivil(value - 753);
    } else {
      year = value;
    }
  }
  return { year, month, day };
}

/** Lit les préférences brutes de Raycast. */
export function optionsFrom(prefs: {
  language?: string;
  macrons?: boolean;
  grammar?: boolean;
  yearCounting?: string;
  numerals?: string;
  gregorianShift?: boolean;
}): RomanDateOptions {
  return {
    language: prefs.language === "fr" ? "fr" : "en",
    yearCounting: prefs.yearCounting === "ad" ? "ad" : "auc",
    numerals: prefs.numerals === "additive" ? "additive" : "subtractive",
    gregorianShift: !!prefs.gregorianShift,
    macrons: !!prefs.macrons,
    grammar: !!prefs.grammar,
  };
}

// ISO proleptique, avec année astronomique. La saisie civile conserve son propre calendrier.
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
