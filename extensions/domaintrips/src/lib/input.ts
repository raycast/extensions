export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const PORT_ERROR = "The port must be a number from 1 to 65535.";

function authorityOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/^[^@]*@/, "");
}

function parsePort(text: string): number | undefined {
  if (!/^\d{1,5}$/.test(text)) return undefined;
  const port = Number(text);
  return port >= 1 && port <= 65535 ? port : undefined;
}

export function hostOf(value: string): string {
  const authority = authorityOf(value);
  const bracketed = /^\[([^\]]+)\]/.exec(authority);
  if (bracketed) return bracketed[1];
  return (authority.split(":").length === 2 ? authority.split(":")[0] : authority).replace(/\.$/, "");
}

/** A host with an optional port; a port that is not 1 to 65535 is an error, never a silent 443. */
export function checkHost(value: string): Checked<{ host: string; port?: number }> {
  const authority = authorityOf(value);
  const bracketed = /^\[([^\]]+)\](?::(.*))?$/.exec(authority);
  let host = authority;
  let portText: string | undefined;
  if (bracketed) {
    host = bracketed[1];
    portText = bracketed[2];
  } else if (authority.split(":").length === 2) {
    [host, portText] = authority.split(":");
  }
  host = host.replace(/\.$/, "");
  if (!host) return { ok: false, error: "Enter a host name." };
  if (portText === undefined) return { ok: true, value: { host } };
  const port = parsePort(portText);
  return port ? { ok: true, value: { host, port } } : { ok: false, error: PORT_ERROR };
}

export function checkPort(value: number): Checked<number> {
  if (Number.isInteger(value) && value >= 1 && value <= 65535) return { ok: true, value };
  return { ok: false, error: PORT_ERROR };
}

/** An http(s) URL without a user name or password. The #fragment is removed unless `keepFragment` is set. */
export function checkUrl(value: string, { keepFragment = false } = {}): Checked<string> {
  const text = value.trim();
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1].toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") return { ok: false, error: "Enter an http or https URL." };
  let url: URL;
  try {
    url = new URL(scheme ? text : `https://${text}`);
  } catch {
    return { ok: false, error: "Enter a valid URL." };
  }
  if (url.username || url.password) return { ok: false, error: "Remove the user name and password from the URL." };
  if (!keepFragment) url.hash = "";
  return { ok: true, value: url.toString() };
}
