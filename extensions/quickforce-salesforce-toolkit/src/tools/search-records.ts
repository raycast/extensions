import { withToolOrg } from "../lib/ai-tools";
import { searchSalesforce } from "../lib/sfdx";

type Input = {
  /** Words to search for, such as a company, person, email or case subject. At least 2 characters. */
  searchTerm: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Keyword search (SOSL) across Accounts, Contacts, Opportunities, Leads and Cases. Use it to find a record by
 * name when the object or exact spelling isn't known. For filters or other objects, use run-soql.
 */
export default async function tool(input: Input) {
  return withToolOrg(input.org, async (org) => {
    const records = (await searchSalesforce(input.searchTerm, org.target)) as Record<string, unknown>[];
    return {
      records: records.slice(0, 50).map((r) => {
        const { attributes, Id, Name, CaseNumber, Subject, ...rest } = r as {
          attributes?: { type?: string };
          Id: string;
          Name?: string;
          CaseNumber?: string;
          Subject?: string;
        } & Record<string, unknown>;
        return {
          object: attributes?.type,
          id: Id,
          name: Name ?? (CaseNumber ? `${CaseNumber}${Subject ? `: ${Subject}` : ""}` : undefined),
          ...rest,
        };
      }),
    };
  });
}
