import { Tool } from "@raycast/api";
import { selectSpace } from "../orb";
import { perform, spaces } from "../run";

type Input = {
  /**
   * The id of the Space, from get-spaces.
   */
  spaceId: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const listed = await spaces();
  const space = typeof listed === "string" ? undefined : listed.find((s) => s.id === input.spaceId);
  return {
    message: "Orb will come to the front and show this Space.",
    info: [{ name: "Space", value: space?.name ?? input.spaceId }],
  };
};

/**
 * Show a Space in the front Orb window and bring Orb to the front.
 */
export default async function tool(input: Input) {
  await perform(selectSpace, "That Space is no longer there", input.spaceId);
  return "Orb is showing the Space.";
}
