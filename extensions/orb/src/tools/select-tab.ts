import { selectTab } from "../orb";
import { perform } from "../run";

type Input = {
  /**
   * The id of the tab, from get-tabs.
   */
  tabId: string;
  /**
   * The spaceId of that tab, from get-tabs.
   */
  spaceId: string;
};

/**
 * Show a tab in the front Orb window and bring Orb to the front.
 */
export default async function tool(input: Input) {
  await perform(selectTab, "That tab is no longer there", input.spaceId, input.tabId);
  return "Orb is showing the tab.";
}
