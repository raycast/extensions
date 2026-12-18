import { describeObject, withToolOrg } from "../lib/ai-tools";

type Input = {
  /** The object's API name, such as Account, Opportunity or Invoice__c. Use search-objects first if unsure. */
  objectName: string;
  /** Optional words to narrow the fields, such as "SLA" or "amount". Matched against field names, labels and help text. */
  fieldFilter?: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Get an object's fields (API name, label, type, picklist values, lookup targets, relationship names) and its
 * child relationships. Call this before writing SOQL on an object you haven't described in this chat, so field
 * and relationship names are exact.
 */
// Fields that are never useful for SOQL or for setting values, but cost the model tokens.
const NOISE_FIELDS = new Set([
  "IsDeleted",
  "MasterRecordId",
  "SystemModstamp",
  "LastViewedDate",
  "LastReferencedDate",
  "PhotoUrl",
  "Jigsaw",
  "JigsawContactId",
  "JigsawCompanyId",
  "CleanStatus",
  "IsPriorityRecord",
  "UserRecordAccessId",
]);

// Child relationships the model almost never needs: sharing, history, feeds, files and other platform plumbing.
const NOISE_CHILD =
  /(Share|History|Histories|Feed|ChangeEvent|Relation|Recipient|SentResult|Assignment|Subscription|StagedRecord|CleanInfo|Attachment|ContentDocument|DocumentLink|RecordAction|OrchestrationWorkItem|EmailPreferredPerson|Consent|DuplicateRecordItem|ContactPointOttSvc|CollaborationGroupRecord)s?$/;

export default async function tool(input: Input) {
  return withToolOrg(input.org, async (org, conn) => {
    const description = await describeObject(org, conn, input.objectName.trim());
    const words = (input.fieldFilter ?? "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    const fields =
      words.length === 0
        ? description.fields.filter((f) => !NOISE_FIELDS.has(f.name))
        : description.fields.filter((f) => {
            const hay = `${f.name} ${f.label} ${f.helpText ?? ""}`.toLowerCase().replace(/_/g, " ");
            return words.some((w) => hay.includes(w));
          });
    return {
      object: description.name,
      label: description.label,
      fieldCount: description.fields.length,
      // Long picklists (countries, for example) are cut to 50 values to keep the answer small.
      fields: fields.map((f) =>
        f.picklistValues && f.picklistValues.length > 50
          ? { ...f, picklistValues: f.picklistValues.slice(0, 50), picklistValueCount: f.picklistValues.length }
          : f,
      ),
      childRelationships:
        words.length === 0
          ? description.childRelationships.filter((c) => !NOISE_CHILD.test(c.childObject)).slice(0, 30)
          : undefined,
    };
  });
}
