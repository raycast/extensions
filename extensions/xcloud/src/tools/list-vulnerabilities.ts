import { api } from "../lib/api";

type Input = {
  /** A site uuid from list-sites. */
  siteUuid: string;
};

export default async function tool({ siteUuid }: Input) {
  const items = await api.vulnerabilities(siteUuid);
  return {
    total: items.length,
    vulnerabilities: items.map((item) => ({
      title: item.title,
      slug: item.slug,
      severity: item.severity,
      exploited: item.exploited ?? false,
      currentVersion: item.current_version,
      fixedIn: item.fixed_in,
    })),
  };
}
