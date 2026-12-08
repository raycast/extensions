import { getPinnedEntries } from "../lib/pinned";
import { listProjects } from "../lib/projects";

type Input = {
  /** Optional part of the project name or path to match, ignoring case. */
  query?: string;
};

export default async function listPinnedProjects({ query }: Input) {
  return listProjects(getPinnedEntries(), query);
}
