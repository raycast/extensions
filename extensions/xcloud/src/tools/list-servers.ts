import { api } from "../lib/api";
import { serverStatus } from "../lib/format";

type Input = {
  /** Part of a server name or IP address. Leave out to list every server. */
  search?: string;
  /** Page number, starting at 1. */
  page?: number;
};

export default async function tool({ search, page }: Input) {
  const { items, pagination } = await api.servers({ search, page });
  return {
    total: pagination.total,
    page: pagination.current_page,
    lastPage: pagination.last_page,
    servers: items.map((server) => ({
      uuid: server.uuid,
      name: server.name,
      ipAddress: server.ip_address ?? server.ipv6_address,
      status: serverStatus(server),
      sites: server.total_site,
      provider: server.provider,
      phpVersion: server.php_version,
      dashboardUrl: server.dashboard_url,
    })),
  };
}
