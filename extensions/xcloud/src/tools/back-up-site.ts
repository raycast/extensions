import type { Tool } from "@raycast/api";
import { api } from "../lib/api";

type Input = {
  /** A site uuid from list-sites. */
  siteUuid: string;
  /** "local" keeps the backup on the server. "remote" sends it to the site's remote storage. Default: local. */
  destination?: "local" | "remote";
};

export const confirmation: Tool.Confirmation<Input> = async ({ siteUuid, destination = "local" }) => {
  const site = await api.site(siteUuid);
  return {
    message: `Back up ${site.name}?`,
    info: [{ name: "Save To", value: destination === "remote" ? "Remote storage" : "This server" }],
  };
};

export default async function tool({ siteUuid, destination = "local" }: Input) {
  await api.backup(siteUuid, destination);
  return { started: true, note: "The backup is running. Call list-site-events for the result." };
}
