import { getAllOrgMetadata, getScratchOrgExpiration, listOrgs } from "../lib/sfdx";

/**
 * List the Salesforce orgs the user is logged in to through the Salesforce CLI: alias, the user's own label,
 * username, which one is the default, and when scratch orgs expire. Use it to find the org a user means
 * ("prod", "my sandbox") before calling other tools, or to answer questions about their orgs.
 */
export default async function tool() {
  const [orgs, metadata] = await Promise.all([listOrgs(), getAllOrgMetadata()]);
  const list = await Promise.all(
    orgs.map(async (org) => {
      const meta = metadata[org.username];
      const section = meta?.section;
      const mayBeScratch = org.isScratchOrg || section === "Scratch Orgs";
      const expires = mayBeScratch ? await getScratchOrgExpiration(org.username) : null;
      return {
        alias: org.alias,
        label: meta?.label || undefined,
        username: org.username,
        instanceUrl: org.instanceUrl,
        isDefault: org.isDefaultUsername,
        section: section || undefined,
        isScratchOrg: org.isScratchOrg || undefined,
        scratchOrgExpires: expires ? expires.toISOString().slice(0, 10) : undefined,
      };
    }),
  );
  return { orgs: list };
}
