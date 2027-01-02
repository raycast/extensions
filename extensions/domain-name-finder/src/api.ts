import {
  endings,
  packageName,
  type Candidate,
  type DomainState,
  type PackageState,
  type Query,
  type Registry,
} from "./names";

const agent = "findadomain-raycast/1.0 (+https://findadomain.name)";
const json = "application/json";
const npmJson = "application/vnd.npm.install-v1+json";

async function packageStatus(registry: Registry, name: string, signal: AbortSignal): Promise<PackageState> {
  const id = encodeURIComponent(name);
  const npm = registry === "npm";
  const url = npm ? `https://registry.npmjs.org/${id}` : `https://pypi.org/pypi/${id}/json`;
  const accept = npm ? npmJson : json;
  try {
    const response = await fetch(url, {
      signal,
      redirect: "manual",
      headers: { Accept: accept, "User-Agent": agent },
    });
    // The status and media type suffice. Avoid downloading an entire package history.
    await response.body?.cancel();
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (type !== json && type !== accept) return "Unknown";
    if (response.status === 200) return "Listed";
    if (response.status === 404) return "Unlisted";
  } catch {
    // A timeout or a blocked registry provides no evidence about this package.
  }
  return "Unknown";
}

function domainState(row: Record<string, unknown>): DomainState {
  if (row.error) return "Unknown";
  if (row.available === false) return "Taken";
  if (row.available === true && row.is_premium === true) return "Premium";
  if (row.available === true && row.is_premium === false && row.standard_registration === true) return "Available";
  return "Unknown";
}

async function checkDomains(domains: string[], signal: AbortSignal) {
  const states = new Map<string, DomainState>();
  try {
    const response = await fetch("https://findadomain.name/api/mcp", {
      method: "POST",
      signal,
      redirect: "error",
      headers: { "Content-Type": json, Accept: "application/json, text/event-stream", "User-Agent": agent },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "check_availability", arguments: { domains } },
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return states;
    }
    const raw = await response.text();
    const event = raw
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .at(-1);
    const body = JSON.parse(event ? event.slice(5) : raw);
    const answer = body?.result?.structuredContent;
    if (body?.error || body?.result?.isError || answer?.error || !Array.isArray(answer?.results)) return states;
    for (const row of answer.results) {
      if (typeof row?.domain !== "string") continue;
      const name = row.domain.toLowerCase();
      if (domains.includes(name)) states.set(name, states.has(name) ? "Unknown" : domainState(row));
    }
  } catch {
    // Missing rows stay unknown. Keep independent package results usable.
  }
  return states;
}

export async function compare({ labels, preferred, registries }: Query, cancelled?: AbortSignal) {
  const timeout = AbortSignal.timeout(15000);
  const signal = cancelled ? AbortSignal.any([cancelled, timeout]) : timeout;
  const order = [preferred, ...endings.filter((tld) => tld !== preferred)];
  const projects = labels.map((label) => ({
    label,
    domains: order.map((tld) => `${label}.${tld}`),
    packages: registries.map((registry) => ({ registry, name: packageName(label, registry) })),
  }));

  // Each registry has one bounded queue. Two labels can refer to the same PyPI package.
  const packages = new Map<string, PackageState>();
  async function checkRegistry(registry: Registry) {
    for (const label of labels) {
      const name = packageName(label, registry);
      const key = `${registry}/${name}`;
      if (signal.aborted || packages.has(key)) continue;
      packages.set(key, await packageStatus(registry, name, signal));
    }
  }
  const [states] = await Promise.all([
    checkDomains(
      projects.flatMap((p) => p.domains),
      signal,
    ),
    ...registries.map(checkRegistry),
  ]);
  cancelled?.throwIfAborted();

  const rows: Candidate[] = projects.map(({ label, domains, packages: ids }) => ({
    label,
    packages: ids.map(({ registry, name }) => ({
      registry,
      name,
      state: packages.get(`${registry}/${name}`) ?? "Unknown",
    })),
    domains: domains.map((name) => ({ name, state: states.get(name) ?? "Unknown" })),
  }));
  return { rows, checked: new Date() };
}
