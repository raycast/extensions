import { spaces } from "../run";

/**
 * List the Spaces of the profile the front Orb window is on, with each Space's id, name and tab count,
 * and whether it is the Space that window shows. Private windows are never included.
 */
export default async function tool() {
  const listed = await spaces();
  if (typeof listed === "string") throw new Error(listed);
  return listed.map(({ id, name, current, tabs }) => ({ id, name, current, tabCount: tabs.length }));
}
