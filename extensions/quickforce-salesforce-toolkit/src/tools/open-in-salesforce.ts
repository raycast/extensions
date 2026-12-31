import { extractRecordId, objectForId, toolErrorMessage, withToolOrg } from "../lib/ai-tools";
import { openOrgToPage, openRecordInOrg } from "../lib/sfdx";

type Input = {
  /** A record ID or Lightning record link to open. */
  recordId?: string;
  /**
   * A Lightning page to open instead of a record, starting with "/lightning/", such as "/lightning/o/Case/list",
   * "/lightning/setup/AsyncApexJobs/home" or "/lightning/page/home". Leave empty when opening a record.
   */
  path?: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Only Lightning pages: this tool runs without a confirmation, so it must not reach servlets, Visualforce or
 * classic URLs that act on a GET (Login As through /servlet/servlet.su, /secur/logout.jsp). No "..", encoded
 * characters that could hide one, or backslashes.
 */
function isOpenablePath(path: string): boolean {
  return /^\/lightning\/[A-Za-z0-9_\-/]+(\?[A-Za-z0-9_\-=&.]*)?$/.test(path) && !path.includes("..");
}

/**
 * Open a record, list view or Setup page of an org in the user's browser, already signed in. It only opens a
 * page and changes nothing. Give either a record ID or a path.
 */
export default async function tool(input: Input) {
  const id = input.recordId ? extractRecordId(input.recordId) : undefined;
  const path = input.path?.trim();
  if (!id && !path) throw new Error("Give a record ID or a Salesforce path to open.");
  if (!id && path && !isOpenablePath(path)) {
    throw new Error('Only Lightning pages can be opened, with a path like "/lightning/o/Case/list".');
  }
  return withToolOrg(input.org, async (org, conn) => {
    try {
      if (id) {
        const object = await objectForId(org, conn, id);
        await openRecordInOrg(org.target, object.name, id);
        return { opened: `${object.label} ${id}` };
      }
      await openOrgToPage(org.target, "custom", path);
      return { opened: path };
    } catch (error) {
      throw new Error(toolErrorMessage(error, org.label));
    }
  });
}
