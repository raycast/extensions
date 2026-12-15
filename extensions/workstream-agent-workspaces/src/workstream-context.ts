import {
  isRepoActive,
  listStreamMetadata,
  listStreams,
  readStatus,
  summarizeActivity,
} from "./workstream.ts";
import type { Settings } from "./workstream.ts";

export const workstreamUriPrefix = "workstream://stream/";

export async function searchWorkstreamMentions(
  settings: Settings,
  query: string,
) {
  const streams =
    (await listStreamMetadata(settings)) ?? (await listStreams(settings));
  const search = query.trim().toLowerCase();
  return streams
    .filter((stream) => stream.name.toLowerCase().includes(search))
    .slice(0, 50)
    .map((stream) => ({
      title: stream.name,
      description: `${stream.owner} · ${stream.repo_count} ${stream.repo_count === 1 ? "repo" : "repos"}`,
      uri: workstreamUriPrefix + encodeURIComponent(stream.name),
    }));
}

export async function inspectWorkstream(settings: Settings, name: string) {
  const status = await readStatus(settings, name);
  return {
    name: status.name,
    lease: status.lease,
    active_repos: status.active_repos ?? summarizeActivity(status.repos),
    checked_at: new Date().toISOString(),
    repos: status.repos.map((repo) => ({
      name: repo.alias,
      branch: repo.branch,
      ahead: repo.ahead,
      behind: repo.behind,
      dirty_count: repo.dirty_count,
      untracked_count: repo.untracked_count,
      submodules: repo.submodules,
      active: isRepoActive(repo),
    })),
  };
}

export function workstreamFromUri(uri: string): string {
  if (!uri.startsWith(workstreamUriPrefix))
    throw new Error("Invalid workstream reference.");
  const name = decodeURIComponent(uri.slice(workstreamUriPrefix.length));
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..")) {
    throw new Error("Invalid workstream reference.");
  }
  return name;
}
