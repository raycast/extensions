/**
 * The calculation methods, as in the Unroll app (src/features/prayer/methods.ts): each AlAdhan method named after
 * a place is the default there, Germany follows Diyanet, and everywhere else the Muslim World League.
 */
export type AsrSchool = 0 | 1;

export const METHOD_DIYANET = 13;
export const DEFAULT_METHOD = 3;

export const COUNTRY_METHOD: Readonly<Record<string, number>> = {
  PK: 1,
  US: 2,
  CA: 2,
  SA: 4,
  EG: 5,
  IR: 7,
  AE: 8,
  BH: 8,
  OM: 8,
  KW: 9,
  QA: 10,
  SG: 11,
  FR: 12,
  TR: 13,
  DE: 13,
  RU: 14,
  MY: 17,
  TN: 18,
  DZ: 19,
  ID: 20,
  MA: 21,
  PT: 22,
  JO: 23,
};

export const METHOD_NAMES: Readonly<Record<number, string>> = {
  0: "Jafari, Shia Ithna-Ashari",
  1: "University of Islamic Sciences, Karachi",
  2: "Islamic Society of North America",
  3: "Muslim World League",
  4: "Umm Al-Qura University, Makkah",
  5: "Egyptian General Authority of Survey",
  7: "Institute of Geophysics, University of Tehran",
  8: "Gulf Region",
  9: "Kuwait",
  10: "Qatar",
  11: "Majlis Ugama Islam Singapura",
  12: "Union des Organisations Islamiques de France",
  13: "Diyanet İşleri Başkanlığı",
  14: "Spiritual Administration of Muslims of Russia",
  15: "Moonsighting Committee Worldwide",
  16: "Dubai",
  17: "JAKIM",
  18: "Tunisia",
  19: "Algeria",
  20: "Kementerian Agama Republik Indonesia",
  21: "Morocco",
  22: "Comunidade Islâmica de Lisboa",
  23: "Ministry of Awqaf, Jordan",
};

/** The method a place starts with: its country's own, or the Muslim World League. */
export function methodForCountry(countryCode: string | undefined): number {
  return COUNTRY_METHOD[(countryCode ?? "").toUpperCase()] ?? DEFAULT_METHOD;
}
