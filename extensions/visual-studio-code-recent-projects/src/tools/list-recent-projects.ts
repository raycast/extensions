import { getRecentEntries } from "../lib/db";
import { listProjects } from "../lib/projects";

type Input = {
  /** Optional part of the project name or path to match, ignoring case. */
  query?: string;
};

export default async function listRecentProjects({ query }: Input) {
  return listProjects(await getRecentEntries(), query);
}
