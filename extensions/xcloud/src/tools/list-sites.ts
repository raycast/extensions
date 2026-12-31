import { api } from "../lib/api";
import { siteStatus } from "../lib/format";

type Input = {
  /** Part of a domain or site title. Leave out to list every site. */
  search?: string;
  /** Only sites on this server: a uuid from list-servers. */
  serverUuid?: string;
  /** Page number, starting at 1. */
  page?: number;
};

export default async function tool({ search, serverUuid, page }: Input) {
  const { items, pagination } = await api.sites({ search, server_uuid: serverUuid, page });
  return {
    total: pagination.total,
    page: pagination.current_page,
    lastPage: pagination.last_page,
    sites: items.map((site) => ({
      uuid: site.uuid,
      domain: site.domain_name || site.name,
      type: site.type,
      status: siteStatus(site).text,
      phpVersion: site.php_version,
      server: site.server?.name,
      deploysFromGit: site.is_git ?? false,
      dashboardUrl: site.dashboard_url,
    })),
  };
}
