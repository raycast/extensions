import { listProjects, toolContext } from "../api/aiTools.service";

/**
 * Get the user's areas (e.g. Work, Personal) and open projects with their area, aliases, descriptions, open task counts and recent task titles.
 * Use it to choose the project for new or moved tasks, and to match the style of existing task titles.
 */
export default async function tool() {
  return listProjects(await toolContext());
}
