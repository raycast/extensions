import { FOLDER_OPTIONS } from "~/constants/general";
import { CARD_BRANDS, Field, FieldType, IDENTITY_TITLES, Item, ItemType, Login, Reprompt, Uris } from "~/types/vault";
import { DisplayableError } from "~/utils/errors";

export type EditItemValues = Record<string, string | boolean>;

export type FieldSpec = {
  key: string;
  title: string;
  placeholder?: string;
  secret?: boolean;
  options?: readonly string[];
};

type EditableSection = "login" | "card" | "identity";

const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1));

const LOGIN_FIELDS: FieldSpec[] = [
  { key: "username", title: "Username", placeholder: "john.doe@mail.com" },
  { key: "password", title: "Password", placeholder: "Enter password", secret: true },
  { key: "totp", title: "TOTP Secret", placeholder: "Secret key or otpauth:// URI", secret: true },
];

const CARD_FIELDS: FieldSpec[] = [
  { key: "cardholderName", title: "Cardholder Name", placeholder: "John Doe" },
  { key: "brand", title: "Brand", options: Object.values(CARD_BRANDS) },
  { key: "number", title: "Number", placeholder: "Card number", secret: true },
  { key: "expMonth", title: "Expiration Month", options: MONTHS },
  { key: "expYear", title: "Expiration Year", placeholder: "2030" },
  { key: "code", title: "Security Code", placeholder: "123", secret: true },
];

const IDENTITY_FIELDS: FieldSpec[] = [
  { key: "title", title: "Title", options: Object.values(IDENTITY_TITLES) },
  { key: "firstName", title: "First Name", placeholder: "John" },
  { key: "middleName", title: "Middle Name" },
  { key: "lastName", title: "Last Name", placeholder: "Doe" },
  { key: "username", title: "Username", placeholder: "johndoe" },
  { key: "company", title: "Company" },
  { key: "email", title: "Email", placeholder: "john.doe@mail.com" },
  { key: "phone", title: "Phone", placeholder: "+1 555 0100" },
  { key: "ssn", title: "Social Security Number", secret: true },
  { key: "passportNumber", title: "Passport Number", secret: true },
  { key: "licenseNumber", title: "License Number", secret: true },
  { key: "address1", title: "Address 1" },
  { key: "address2", title: "Address 2" },
  { key: "address3", title: "Address 3" },
  { key: "city", title: "City / Town" },
  { key: "state", title: "State / Province" },
  { key: "postalCode", title: "Zip / Postal Code" },
  { key: "country", title: "Country" },
];

const SECTION_BY_TYPE: Partial<Record<ItemType, { section: EditableSection; fields: FieldSpec[] }>> = {
  [ItemType.LOGIN]: { section: "login", fields: LOGIN_FIELDS },
  [ItemType.CARD]: { section: "card", fields: CARD_FIELDS },
  [ItemType.IDENTITY]: { section: "identity", fields: IDENTITY_FIELDS },
};

export const URIS_ID = "login.uris";

export const getEditableSection = (type: ItemType) => SECTION_BY_TYPE[type];

export const sectionFieldId = (section: EditableSection, key: string) => `${section}.${key}`;

export const customFieldId = (index: number) => `field.${index}`;

const isEditableCustomField = (field: Field) => field.type !== FieldType.LINKED;

const readSection = (item: Item, section: EditableSection) => (item[section] ?? {}) as Record<string, unknown>;

const textOrNull = (value: string | boolean | undefined) => (typeof value === "string" && value !== "" ? value : null);

export function toEditItemValues(item: Item): EditItemValues {
  const editable = getEditableSection(item.type);
  const sectionValues = (editable?.fields ?? []).map((spec) => [
    sectionFieldId(editable!.section, spec.key),
    String(readSection(item, editable!.section)[spec.key] ?? ""),
  ]);
  const customValues = (item.fields ?? []).map((field, index) => [
    customFieldId(index),
    field.type === FieldType.BOOLEAN ? field.value === "true" : (field.value ?? ""),
  ]);
  const uris = (item.login?.uris ?? []).flatMap(({ uri }) => (uri ? [uri] : [])).join("\n");

  return {
    name: item.name,
    folderId: item.folderId ?? FOLDER_OPTIONS.NO_FOLDER,
    notes: item.notes ?? "",
    favorite: item.favorite,
    reprompt: item.reprompt === Reprompt.REQUIRED,
    ...(item.type === ItemType.LOGIN ? { [URIS_ID]: uris } : {}),
    ...Object.fromEntries([...sectionValues, ...customValues]),
  };
}

/** Keeps a stored value that isn't one of the preset options selectable, so saving doesn't clear it */
export function withCurrentOption(options: readonly string[], current: string): readonly string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}

/** Custom fields are matched by position, so the form must not be applied over an item changed elsewhere */
export function assertUnchangedSince(original: Item, current: Item) {
  if (current.revisionDate !== original.revisionDate) {
    throw new DisplayableError("This item was changed elsewhere. Reopen it to edit the latest version.");
  }
}

/** Each stored entry is reused at most once, so repeated URIs keep their own match settings */
function applyUris(existing: Uris[], text: string | boolean | undefined): Uris[] {
  const lines = typeof text === "string" ? text.split("\n").map((line) => line.trim()) : [];
  const { edited } = lines.filter(Boolean).reduce<{ edited: Uris[]; unused: Uris[] }>(
    ({ edited, unused }, uri) => {
      const index = unused.findIndex((entry) => entry.uri === uri);
      if (index < 0) return { edited: [...edited, { match: null, uri }], unused };
      return { edited: [...edited, unused[index]!], unused: unused.filter((_, position) => position !== index) };
    },
    { edited: [], unused: existing }
  );
  return [...edited, ...existing.filter((entry) => !entry.uri)];
}

function applyCustomFieldValue(field: Field, value: string | boolean | undefined): Field["value"] {
  if (field.type === FieldType.BOOLEAN) return String(value === true);
  const text = String(value ?? "");
  return text === "" && !field.value ? field.value : text;
}

function applyCustomFields(fields: Field[], values: EditItemValues): Field[] {
  return fields.map((field, index) =>
    isEditableCustomField(field)
      ? { ...field, value: applyCustomFieldValue(field, values[customFieldId(index)]) }
      : field
  );
}

function applySection(item: Item, values: EditItemValues): Partial<Item> {
  const editable = getEditableSection(item.type);
  if (!editable) return {};
  const { section, fields } = editable;
  const edited = Object.fromEntries(
    fields.map((spec) => [spec.key, textOrNull(values[sectionFieldId(section, spec.key)])])
  );
  const updated = { ...readSection(item, section), ...edited };
  if (section !== "login") return { [section]: updated };
  return { login: { ...(updated as unknown as Login), uris: applyUris(item.login?.uris ?? [], values[URIS_ID]) } };
}

export function applyEditItemValues(item: Item, values: EditItemValues): Item {
  const folderId = values.folderId === FOLDER_OPTIONS.NO_FOLDER ? null : String(values.folderId);
  return {
    ...item,
    ...applySection(item, values),
    name: String(values.name).trim(),
    folderId,
    notes: textOrNull(values.notes),
    favorite: values.favorite === true,
    reprompt: values.reprompt === true ? Reprompt.REQUIRED : Reprompt.NO,
    ...(item.fields ? { fields: applyCustomFields(item.fields, values) } : {}),
  };
}
