import { RemoteProtocol } from "./types";

export type ParsedAddress = { host: string; port?: number; protocol?: RemoteProtocol };

/**
 * Reads "vnc://host:5901", "rdp://host", "host:3389", "[fe80::1]:5900" or a bare host.
 * The protocol comes from the scheme when there is one. Returns undefined for input it cannot read.
 */
export function parseAddress(input: string): ParsedAddress | undefined {
  let rest = input.trim();
  if (rest === "") return undefined;

  let protocol: RemoteProtocol | undefined;
  const scheme = rest.match(/^([a-z]+):\/\//i);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name !== "vnc" && name !== "rdp") return undefined;
    protocol = name;
    rest = rest.slice(scheme[0].length);
  }
  // Drop a user part and any path.
  rest = rest.replace(/^[^@/]*@/, "").replace(/\/.*$/, "");

  let host = rest;
  let portText: string | undefined;
  const bracketed = rest.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (bracketed) {
    host = bracketed[1];
    portText = bracketed[2];
  } else if ((rest.match(/:/g) ?? []).length === 1) {
    [host, portText] = rest.split(":");
  }
  if (host === "" || /\s/.test(host)) return undefined;

  if (portText === undefined || portText === "") return { host, protocol };
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  return { host, port, protocol };
}
