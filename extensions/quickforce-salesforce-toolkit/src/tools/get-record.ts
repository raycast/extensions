import { extractRecordId, objectForId, salesforceErrorText, truncateValue, withToolOrg } from "../lib/ai-tools";

type Input = {
  /** A 15- or 18-character Salesforce record ID, or a Lightning record URL containing one. */
  recordId: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

const SYSTEM_FIELDS = new Set(["attributes", "IsDeleted", "SystemModstamp", "LastViewedDate", "LastReferencedDate"]);

/**
 * Get one record by ID with all its non-empty fields. The object is worked out from the ID's prefix, so it also
 * answers "what is this ID?". Returns a link to open the record in Salesforce.
 */
export default async function tool(input: Input) {
  const id = extractRecordId(input.recordId);
  if (!id) throw new Error("That doesn't look like a Salesforce record ID (15 or 18 letters and digits).");
  return withToolOrg(input.org, async (org, conn) => {
    const object = await objectForId(org, conn, id);
    let record: Record<string, unknown>;
    try {
      record = (await conn.sobject(object.name).retrieve(id)) as unknown as Record<string, unknown>;
    } catch (error) {
      throw new Error(`Couldn't read ${object.label} ${id}: ${salesforceErrorText(error)}`);
    }
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      if (SYSTEM_FIELDS.has(key) || value === null || value === "" || typeof value === "object") continue;
      fields[key] = truncateValue(value);
    }
    return {
      object: object.name,
      objectLabel: object.label,
      id,
      url: `${org.org.instanceUrl}/lightning/r/${object.name}/${id}/view`,
      fields,
    };
  });
}
