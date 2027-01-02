import { faker as fakerDE } from "@faker-js/faker/locale/de";
import { faker as fakerEN } from "@faker-js/faker/locale/en";
import { faker as fakerES } from "@faker-js/faker/locale/es";
import { faker as fakerFR } from "@faker-js/faker/locale/fr";
import { faker as fakerIT } from "@faker-js/faker/locale/it";
import { faker as fakerJA } from "@faker-js/faker/locale/ja";
import { faker as fakerNL } from "@faker-js/faker/locale/nl";
import { faker as fakerRU } from "@faker-js/faker/locale/ru";
import { normalizeCount } from "../../params";
import { joinLines } from "../../types";

const FAKERS = {
  en: fakerEN,
  de: fakerDE,
  fr: fakerFR,
  es: fakerES,
  it: fakerIT,
  nl: fakerNL,
  ru: fakerRU,
  ja: fakerJA,
} as const;

export type FakeLocale = keyof typeof FAKERS;

export const FAKE_LOCALE_OPTIONS: Array<{ title: string; value: FakeLocale }> = [
  { title: "English", value: "en" },
  { title: "German", value: "de" },
  { title: "French", value: "fr" },
  { title: "Spanish", value: "es" },
  { title: "Italian", value: "it" },
  { title: "Dutch", value: "nl" },
  { title: "Russian", value: "ru" },
  { title: "Japanese", value: "ja" },
];

export type FakePersonField =
  "fullName" | "firstName" | "middleName" | "lastName" | "title" | "recordCsv" | "recordJson";
export type FakeGender = "any" | "male" | "female";

export interface FakePersonRecord {
  title: string;
  firstName: string;
  lastName: string;
  fullName: string;
  gender: "male" | "female";
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function safePrefix(f: typeof fakerEN, sex: "male" | "female" | undefined): string {
  try {
    return f.person.prefix(sex);
  } catch {
    // Some locales (e.g. ru) lack person.prefix definitions in Faker v10.
    return fakerEN.person.prefix(sex);
  }
}

function buildPersonRecord(f: typeof fakerEN, gender: FakeGender): FakePersonRecord {
  const rowSex: "male" | "female" =
    gender === "male" || gender === "female" ? gender : Math.random() < 0.5 ? "male" : "female";
  const title = safePrefix(f, rowSex);
  const firstName = f.person.firstName(rowSex);
  const lastName = f.person.lastName(rowSex);
  const fullName = `${firstName} ${lastName}`;
  return { title, firstName, lastName, fullName, gender: rowSex };
}

export function generateFakePerson(field: FakePersonField, gender: FakeGender, count: number, locale: string): string {
  const n = normalizeCount(count);
  const f = FAKERS[locale as FakeLocale] ?? fakerEN;
  const sex = gender === "male" || gender === "female" ? gender : undefined;

  if (field === "recordCsv" || field === "recordJson") {
    const records = Array.from({ length: n }, () => buildPersonRecord(f, gender));
    if (field === "recordJson") {
      return JSON.stringify(records, null, 2);
    }
    const header = "title,firstName,lastName,fullName,gender";
    const rows = records.map((r) =>
      [r.title, r.firstName, r.lastName, r.fullName, r.gender].map(escapeCsvCell).join(","),
    );
    return joinLines([header, ...rows]);
  }

  return joinLines(
    Array.from({ length: n }, () => {
      switch (field) {
        case "fullName":
          return f.person.fullName(sex ? { sex } : undefined);
        case "firstName":
          return f.person.firstName(sex);
        case "middleName":
          return f.person.middleName(sex);
        case "lastName":
          return f.person.lastName(sex);
        case "title":
          return safePrefix(f, sex);
        default:
          throw new Error(`Unknown person field: "${String(field)}".`);
      }
    }),
  );
}
