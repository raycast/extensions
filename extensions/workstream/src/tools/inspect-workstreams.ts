import { getPreferenceValues } from "@raycast/api";
import { refreshSnapshot } from "../stream-cache.ts";
import { inspectWorkstream } from "../workstream-context.ts";
import type { Settings } from "../workstream.ts";

type Input = {
  /** Exact workstream name. Omit to list workstreams. */
  name?: string;
  /** Exact lease owner, such as human:jose. Applies when listing workstreams. */
  owner?: string;
  /** Include only workstreams with uncommitted changes. Applies when listing. */
  dirtyOnly?: boolean;
};

export default async function inspect(input: Input) {
  const settings = getPreferenceValues<Settings>();
  const name = input.name?.trim();
  if (name) return inspectWorkstream(settings, name);

  const snapshot = await refreshSnapshot(settings);
  const owner = input.owner?.trim();
  return {
    checked_at: new Date(snapshot.checkedAt).toISOString(),
    streams: snapshot.streams
      .filter((stream) => !owner || stream.owner === owner)
      .filter((stream) => !input.dirtyOnly || !stream.clean)
      .map((stream) => ({
        name: stream.name,
        owner: stream.owner,
        repo_count: stream.repo_count,
        clean: stream.clean,
        active_repos: stream.active_repos,
      })),
  };
}
