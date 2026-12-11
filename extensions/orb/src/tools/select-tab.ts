import { Tool } from "@raycast/api";
import { selectTab } from "../orb";
import { perform, spaces } from "../run";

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

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const listed = await spaces();
  const tab = typeof listed === "string" ? undefined : listed.flatMap((s) => s.tabs).find((t) => t.id === input.tabId);
  return {
    message: "Orb will come to the front and show this tab.",
    info: [
      { name: "Tab", value: tab?.title ?? input.tabId },
      { name: "Space", value: tab?.spaceName ?? input.spaceId },
    ],
  };
};

/**
 * Show a tab in the front Orb window and bring Orb to the front.
 */
export default async function tool(input: Input) {
  await perform(selectTab, "That tab is no longer there", input.spaceId, input.tabId);
  return "Orb is showing the tab.";
}
