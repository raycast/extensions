import { selectSpace } from "../orb";
import { perform } from "../run";

type Input = {
  /**
   * The id of the Space, from get-spaces.
   */
  spaceId: string;
};

/**
 * Show a Space in the front Orb window and bring Orb to the front.
 */
export default async function tool(input: Input) {
  await perform(selectSpace, "That Space is no longer there", input.spaceId);
  return "Orb is showing the Space.";
}
