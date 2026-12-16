import { getObjectList, withToolOrg } from "../lib/ai-tools";

type Input = {
  /** Words for the object, such as "opportunity line item", "contract" or "invoice". Matched against API names and labels. */
  query: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Find Salesforce object API names from a plain name ("opportunity products" → OpportunityLineItem, or a custom
 * object like Invoice__c). Use before describe-object or run-soql when unsure of an object's API name.
 */
export default async function tool(input: Input) {
  return withToolOrg(input.org, async (org, conn) => {
    const objects = await getObjectList(org, conn);
    const words = input.query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1)
      .map((w) => w.replace(/s$/, ""));
    const scored = objects
      .filter((o) => o.queryable)
      .map((o) => {
        const hay = `${o.name} ${o.label} ${o.labelPlural}`.toLowerCase().replace(/_/g, " ");
        const hits = words.filter((w) => hay.includes(w)).length;
        const exact = o.label.toLowerCase() === input.query.trim().toLowerCase() ? 2 : 0;
        // Prefer main objects over Share, History, Feed and ChangeEvent companions.
        const companion = /(Share|History|Feed|ChangeEvent|__mdt|__e)$/i.test(o.name) ? 1 : 0;
        return { o, score: hits * 3 + exact - companion };
      })
      .filter((x) => words.length === 0 || x.score >= words.length * 3 - 1)
      .sort((a, b) => b.score - a.score || a.o.name.length - b.o.name.length)
      .slice(0, 15);
    return {
      matches: scored.map(({ o }) => ({ name: o.name, label: o.label, custom: o.custom || undefined })),
    };
  });
}
