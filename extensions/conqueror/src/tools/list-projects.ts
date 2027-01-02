import { listProjects } from "../lib/api";

/**
 * List the user's Conqueror projects. Each project has a market (locationCode and languageCode)
 * that the other tools use by default.
 */
export default async function tool() {
  return listProjects();
}
