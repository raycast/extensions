import {
  flattenRecord,
  isCountOnlyQuery,
  MAX_ROWS,
  prepareReadOnlyQuery,
  salesforceErrorText,
  withToolOrg,
} from "../lib/ai-tools";

type Input = {
  /** One SOQL SELECT query. Use exact API names from describe-object. Prefer COUNT() or GROUP BY for "how many" questions (no LIMIT is added to those). */
  query: string;
  /** Set to true to query the Tooling API (ApexClass, ApexTrigger, Flow, ValidationRule and other metadata). */
  tooling?: boolean;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Run a read-only SOQL query against a Salesforce org and return up to 200 rows, with related fields flattened
 * ("Account.Name") and long text cut. Only SELECT is allowed; LIMIT 200 is added when there's no LIMIT.
 * On an error the message includes Salesforce's error code, so the query can be fixed and retried.
 */
export default async function tool(input: Input) {
  const query = prepareReadOnlyQuery(input.query);
  return withToolOrg(input.org, async (_org, conn) => {
    try {
      const api = input.tooling ? conn.tooling : conn;
      const result = await api.query<Record<string, unknown>>(query);
      // COUNT() has no rows: the answer is totalSize.
      if (isCountOnlyQuery(query)) return { query, count: result.totalSize };
      const records = result.records.slice(0, MAX_ROWS).map((r) => flattenRecord(r));
      return {
        query,
        totalSize: result.totalSize,
        returned: records.length,
        moreAvailable: records.length > 0 && (!result.done || result.totalSize > records.length) ? true : undefined,
        records,
      };
    } catch (error) {
      throw new Error(`Query failed: ${salesforceErrorText(error)}`);
    }
  });
}
