import { spaces } from "../run";

type Input = {
  /**
   * The id of one Space, from get-spaces, to list only its tabs. Leave out to list the tabs of every Space.
   */
  spaceId?: string;
};

/**
 * List Orb's tabs: pinned tabs, tabs in folders and tabs that are not loaded, each with its id, title, URL
 * and Space. Tabs in private windows are never included.
 */
export default async function tool(input: Input) {
  const listed = await spaces();
  if (typeof listed === "string") throw new Error(listed);
  return listed.filter((space) => !input.spaceId || space.id === input.spaceId).flatMap((space) => space.tabs);
}
