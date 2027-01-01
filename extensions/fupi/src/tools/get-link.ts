import { findLink } from "../api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "../auth";

type Input = {
  /**
   * The link's ending, the part after the slash. For https://fupi.to/launch it is launch.
   */
  key: string;
  /**
   * The short domain, for https://fupi.to/launch it is fupi.to. Only needed when the same ending is used on two domains.
   */
  domain?: string;
};

/**
 * Reads one Fupi short link by its ending, with its id, destination, note, tags, status, whether it is locked, and total clicks.
 */
async function tool(input: Input) {
  return findLink(input.key, input.domain);
}

export default withAccessToken(fupiAuth)(tool);
