function authorityOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/^[^@]*@/, "");
}

function splitHost(value: string): { host: string; port?: string } {
  const authority = authorityOf(value);
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/.exec(authority);
  if (bracketed) return { host: bracketed[1], port: bracketed[2] };
  const colons = authority.split(":").length - 1;
  if (colons !== 1) return { host: authority };
  const [host, port] = authority.split(":");
  return /^\d+$/.test(port) ? { host, port } : { host: authority };
}

export function hostOf(value: string): string {
  return splitHost(value).host.replace(/\.$/, "");
}

export function portOf(value: string): number | undefined {
  const port = Number(splitHost(value).port ?? 0);
  return port > 0 && port < 65536 ? port : undefined;
}

export function urlOf(value: string): string {
  const text = value.trim();
  return /^https?:\/\//i.test(text) ? text : `https://${text}`;
}
