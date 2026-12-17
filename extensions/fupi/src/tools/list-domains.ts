import { listDomains } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

/**
 * Lists the short domains the user can make links on: the plan's Fupi domain (kind system) and their own custom domains, each with its status. Only active domains can be used for new links.
 */
async function tool() {
  return listDomains();
}

export default withAccessToken(fupiAuth)(tool);
