import { api } from "../lib/api";

type Input = {
  /** A site uuid from list-sites. */
  siteUuid: string;
};

/** What happened on a site recently, newest first: deploys, backups, cache purges and updates. */
export default async function tool({ siteUuid }: Input) {
  const { items } = await api.events(siteUuid);
  return items.map((event) => ({
    name: event.name,
    status: event.status,
    startedAt: event.created_at,
    // The output itself stays out: deploy logs can hold tokens and environment variables
    exitCode: event.exit_code ?? undefined,
  }));
}
