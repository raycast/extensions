import { allConnections, ENGINES, readSections } from "../lib/connections";

/** The user's NothingTable connections, without any secret (the app keeps those in the keychain). */
export default async function getConnections() {
  return allConnections(readSections()).map((c) => ({
    id: c.id,
    name: c.name,
    engine: ENGINES[c.engine].name,
    group: c.groupName ?? undefined,
    environment: c.environment ?? undefined,
    address: c.address || undefined,
    database: c.database ?? undefined,
    safeMode: c.safeMode,
  }));
}
