import { ContactFormValues, Person } from "./types";

export const SYSTEM_CONTACT_GROUPS = new Set([
  "contactGroups/myContacts",
  "contactGroups/starred",
  "contactGroups/chatBuddies",
  "contactGroups/all",
  "contactGroups/blocked",
  "contactGroups/family",
  "contactGroups/friends",
  "contactGroups/coworkers",
]);

export function getDisplayName(person: Person): string {
  const name = person.names?.[0];
  if (name?.displayName) return name.displayName;
  if (name?.givenName || name?.familyName) {
    return [name.givenName, name.familyName].filter(Boolean).join(" ");
  }
  return (
    person.organizations?.[0]?.name ?? person.emailAddresses?.[0]?.value ?? person.phoneNumbers?.[0]?.value ?? "Unknown"
  );
}

export function getPrimaryEmail(person: Person): string | undefined {
  const primary = person.emailAddresses?.find((e) => e.metadata?.primary);
  return primary?.value ?? person.emailAddresses?.[0]?.value;
}

export function getPrimaryPhone(person: Person): string | undefined {
  const primary = person.phoneNumbers?.find((p) => p.metadata?.primary);
  return primary?.value ?? person.phoneNumbers?.[0]?.value;
}

export function getPhotoUrl(person: Person): string | undefined {
  const photo = person.photos?.find((p) => !p.default);
  return photo?.url;
}

export function getContactUrl(person: Person): string {
  const id = person.resourceName.replace("people/", "");
  return `https://contacts.google.com/person/${id}`;
}

export function isStarred(person: Person): boolean {
  return (
    person.memberships?.some((m) => m.contactGroupMembership?.contactGroupResourceName === "contactGroups/starred") ??
    false
  );
}

export function formatBirthday(person: Person): string | undefined {
  const bday = person.birthdays?.[0];
  if (!bday?.date) return undefined;
  const { year, month, day } = bday.date;
  if (!month || !day) return bday.text;
  const monthStr = String(month).padStart(2, "0");
  const dayStr = String(day).padStart(2, "0");
  return year ? `${year}-${monthStr}-${dayStr}` : `${monthStr}-${dayStr}`;
}

export function contactToFormValues(person: Person): ContactFormValues {
  const name = person.names?.[0];
  const emails = person.emailAddresses ?? [];
  const phones = person.phoneNumbers ?? [];
  const org = person.organizations?.[0];
  const bio = person.biographies?.[0];
  const memberships = person.memberships ?? [];

  return {
    firstName: name?.givenName ?? "",
    lastName: name?.familyName ?? "",
    email: emails[0]?.value ?? "",
    phone: phones[0]?.value ?? "",
    company: org?.name ?? "",
    jobTitle: org?.title ?? "",
    notes: bio?.value ?? "",
    address: person.addresses?.[0]?.formattedValue ?? "",
    email2: emails[1]?.value ?? "",
    phone2: phones[1]?.value ?? "",
    birthday: formatBirthday(person) ?? "",
    labels: memberships
      .filter(
        (m) =>
          m.contactGroupMembership?.contactGroupResourceName &&
          !SYSTEM_CONTACT_GROUPS.has(m.contactGroupMembership.contactGroupResourceName),
      )
      .map((m) => m.contactGroupMembership!.contactGroupResourceName!),
  };
}

export function buildPersonBody(values: ContactFormValues): Partial<Person> {
  const person: Partial<Person> = {
    names: [{ givenName: values.firstName, familyName: values.lastName || undefined }],
  };

  const emails = [values.email, values.email2].filter(Boolean);
  if (emails.length) {
    person.emailAddresses = emails.map((e) => ({ value: e }));
  }

  const phones = [values.phone, values.phone2].filter(Boolean);
  if (phones.length) {
    person.phoneNumbers = phones.map((p) => ({ value: p }));
  }

  if (values.company || values.jobTitle) {
    person.organizations = [{ name: values.company || undefined, title: values.jobTitle || undefined }];
  }

  if (values.address) {
    person.addresses = [{ formattedValue: values.address }];
  }

  if (values.notes) {
    person.biographies = [{ value: values.notes, contentType: "TEXT_PLAIN" }];
  }

  if (values.birthday) {
    const parts = values.birthday.split("-").map(Number);
    if (parts.length === 3) {
      person.birthdays = [{ date: { year: parts[0], month: parts[1], day: parts[2] } }];
    } else if (parts.length === 2) {
      person.birthdays = [{ date: { month: parts[0], day: parts[1] } }];
    }
  }

  if (values.labels?.length) {
    person.memberships = values.labels.map((groupResourceName) => ({
      contactGroupMembership: { contactGroupResourceName: groupResourceName },
    }));
  }

  return person;
}

export type SortField = "first" | "last";

const collator = new Intl.Collator(undefined, { numeric: true });

function sortKey(person: Person, sortField: SortField): string {
  const name = person.names?.[0];
  if (sortField === "last" && name?.familyName) return [name.familyName, name.givenName].filter(Boolean).join(" ");
  if (sortField === "first" && name?.givenName) return [name.givenName, name.familyName].filter(Boolean).join(" ");
  return getDisplayName(person);
}

export function sortContacts(contacts: Person[], sortField: SortField): Person[] {
  const keyed = contacts.map((person) => ({ person, key: sortKey(person, sortField) }));
  keyed.sort((a, b) => collator.compare(a.key, b.key));
  return keyed.map(({ person }) => person);
}

export function groupByLetter(contacts: Person[], sortField: SortField): [string, Person[]][] {
  const groups = new Map<string, Person[]>();
  for (const contact of contacts) {
    const ch = sortKey(contact, sortField).charAt(0).toLocaleUpperCase();
    const key = /\p{L}/u.test(ch) ? ch : "#";
    const group = groups.get(key);
    if (group) group.push(contact);
    else groups.set(key, [contact]);
  }
  return [...groups.entries()].sort(([a], [b]) => {
    if (a === "#") return 1;
    if (b === "#") return -1;
    return collator.compare(a, b);
  });
}

// Letters that Unicode normalisation does not split into a base letter and an accent.
const EXTRA_FOLDS: Record<string, string> = { ł: "l", đ: "d", ø: "o", ß: "ss", æ: "ae", œ: "oe", ı: "i", þ: "th" };

export function foldText(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[łđøßæœıþ]/g, (ch) => EXTRA_FOLDS[ch]);
}

function words(text: string): string[] {
  return foldText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

interface SearchFields {
  name: string;
  nameWords: string[];
  otherWords: string[];
  phoneDigits: string[];
}

const searchFieldsCache = new WeakMap<Person, SearchFields>();

function getSearchFields(person: Person): SearchFields {
  const cached = searchFieldsCache.get(person);
  if (cached) return cached;
  const name = person.names?.[0];
  const nameParts = [getDisplayName(person), name?.givenName, name?.middleName, name?.familyName];
  const otherParts = [
    ...(person.emailAddresses?.map((e) => e.value) ?? []),
    ...(person.organizations?.map((o) => o.name) ?? []),
  ];
  const fields: SearchFields = {
    name: words(getDisplayName(person)).join(" "),
    nameWords: nameParts.flatMap((part) => (part ? words(part) : [])),
    otherWords: otherParts.flatMap((part) => (part ? words(part) : [])),
    phoneDigits: (person.phoneNumbers ?? []).map((p) => (p.value ?? "").replace(/\D/g, "")).filter(Boolean),
  };
  searchFieldsCache.set(person, fields);
  return fields;
}

function tokenMatches(token: string, fields: SearchFields): "exact" | "name" | "other" | undefined {
  if (fields.nameWords.includes(token)) return "exact";
  if (fields.nameWords.some((w) => w.startsWith(token))) return "name";
  if (fields.otherWords.some((w) => w.startsWith(token))) return "other";
  if (/^\d{3,}$/.test(token) && fields.phoneDigits.some((d) => d.includes(token))) return "other";
  return undefined;
}

/**
 * Keeps contacts where every word of the query starts a word in the name, email or company,
 * or appears in a phone number. A query made only of phone characters also matches phone numbers as a whole.
 * Ignores case and accents. Best matches come first.
 */
export function filterContacts(contacts: Person[], query: string): Person[] {
  const tokens = words(query);
  if (tokens.length === 0) return contacts;
  const queryDigits = query.replace(/\D/g, "");
  const phoneQuery = /^[\d\s+().-]+$/.test(query.trim()) && queryDigits.length >= 3 ? queryDigits : undefined;
  const phrase = tokens.join(" ");

  const ranked: { person: Person; rank: number }[] = [];
  for (const person of contacts) {
    const fields = getSearchFields(person);
    let allExact = true;
    let allInName = true;
    let matched = true;
    for (const token of tokens) {
      const where = tokenMatches(token, fields);
      if (!where) {
        matched = false;
        break;
      }
      if (where !== "exact") allExact = false;
      if (where === "other") allInName = false;
    }
    if (!matched) {
      if (!phoneQuery || !fields.phoneDigits.some((d) => d.includes(phoneQuery))) continue;
      ranked.push({ person, rank: 3 });
      continue;
    }
    const rank = fields.name.startsWith(phrase) ? 0 : allExact ? 1 : allInName ? 2 : 3;
    ranked.push({ person, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  return ranked.map(({ person }) => person);
}

export function matchesGroup(person: Person, groupResourceName: string): boolean {
  if (!groupResourceName || groupResourceName === "all") return true;
  return (
    person.memberships?.some((m) => m.contactGroupMembership?.contactGroupResourceName === groupResourceName) ?? false
  );
}
