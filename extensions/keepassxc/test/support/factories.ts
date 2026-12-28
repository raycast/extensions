import type { Entry } from "../../src/keepassxc/xml-entries-parser";

/**
 * Creates an entry whose fields are empty unless given
 *
 * @param fields - The fields to set
 * @returns The entry
 */
const createEntry = (fields: Partial<Entry>): Entry => ({
  uuid: "",
  group: "",
  title: "",
  username: "",
  password: "",
  url: "",
  notes: "",
  totpUrl: "",
  expiryTime: "",
  ...fields,
});

export { createEntry };
