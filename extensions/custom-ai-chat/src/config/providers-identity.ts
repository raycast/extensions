const MULTI_PART_SUFFIXES = new Set(["co", "com", "net", "org", "gov", "edu", "ac"]);

export function slugify(value: string, fallback: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

export function deriveProviderIdentity(baseUrl: string): { id: string; name: string } {
  const url = new URL(baseUrl);
  const hostname = url.hostname.toLowerCase();
  const parts = hostname.split(".").filter(Boolean);
  const isIp = /^[\d.]+$/.test(hostname) || hostname.includes(":");

  let label: string;
  if (isIp || parts.length <= 1) {
    label = url.host;
  } else {
    let index = parts.length - 2;
    if (MULTI_PART_SUFFIXES.has(parts[index]) && parts.length >= 3) {
      index -= 1;
    }
    label = parts[index];
  }

  const id = slugify(label, "provider");
  return { id, name: id };
}
