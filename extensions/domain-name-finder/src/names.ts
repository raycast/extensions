export const endings = ["dev", "com", "app", "ai", "io", "co"] as const;
export type Ending = (typeof endings)[number];
export type Registry = "npm" | "PyPI";
export type PackageState = "Listed" | "Unlisted" | "Unknown";
export type DomainState = "Available" | "Premium" | "Taken" | "Unknown";
export type Candidate = {
  label: string;
  packages: { registry: Registry; name: string; state: PackageState }[];
  domains: { name: string; state: DomainState }[];
};
export type Query = { labels: string[]; registries: Registry[]; preferred: Ending };

// Four projects and six endings fit in one check_availability call (25 domains).
export function parseNames(input: string): string | string[] {
  const values = input
    .trim()
    .split(/[,\r\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!values.length) return "Enter at least one project name.";
  for (const name of values) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]$/.test(name) || /^xn--/i.test(name)) {
      return "Use 2 to 63 letters (A-Z) or digits, with hyphens only inside. Leave out scopes, spaces and domain endings.";
    }
  }
  const labels = [...new Set(values.map((name) => name.toLowerCase()))];
  return labels.length > 4 ? "Check up to four different names at a time." : labels;
}

export function packageName(label: string, registry: Registry) {
  // PyPI normalizes runs of separators to a single hyphen (PEP 503).
  return registry === "PyPI" ? label.replace(/-+/g, "-") : label;
}

export function outcome(row: Candidate) {
  if (row.packages.some((pkg) => pkg.state === "Listed")) return "Package already listed";
  if (row.packages.some((pkg) => pkg.state === "Unknown")) return "Package check incomplete";
  if (row.domains[0].state === "Available") return "Unlisted with preferred domain";
  if (row.domains.some((d) => d.state === "Available")) return "Unlisted with another domain";
  if (row.domains.some((d) => d.state === "Unknown")) return "Domain check incomplete";
  return "No standard domain available";
}

export const sections = [
  "Unlisted with preferred domain",
  "Unlisted with another domain",
  "Package check incomplete",
  "Domain check incomplete",
  "No standard domain available",
  "Package already listed",
] as const;

export function report(rows: Candidate[], checked: Date) {
  const lines = rows.map(({ label, packages, domains }) =>
    [
      label,
      ...packages.map((p) => `${p.registry} (${p.name})  ${p.state}`),
      ...domains.map((d) => `${d.name}  ${d.state}`),
    ].join("\n"),
  );
  return [
    `Checked ${checked.toISOString()}`,
    ...lines,
    "Unlisted means no public package record. A registry can still reject the name. Domain availability can change.",
  ].join("\n\n");
}

export function priceLink(domain: string) {
  const url = new URL("https://findadomain.name/");
  url.search = new URLSearchParams({
    q: domain,
    keep: "1",
    ext: "1",
    utm_source: "raycast",
    utm_medium: "extension",
  }).toString();
  return url.toString();
}
