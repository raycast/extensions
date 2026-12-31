import type { Tool } from "@raycast/api";
import { api } from "../lib/api";

type Input = {
  /** A site uuid from list-sites. */
  siteUuid: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ siteUuid }) => {
  const site = await api.site(siteUuid);
  return {
    message: `Purge all caches of ${site.name}?`,
    info: [{ name: "Server", value: site.server?.name ?? "Unknown" }],
  };
};

export default async function tool({ siteUuid }: Input) {
  const { caches } = await api.purgeCache(siteUuid);
  return { caches };
}
