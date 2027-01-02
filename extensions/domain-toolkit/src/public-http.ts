import { LookupAddress, lookup } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, LookupFunction, isIP } from "node:net";

// A checked domain is untrusted: neither its DNS records nor its redirects may make us request local services.
const reserved = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  reserved.addSubnet(network, prefix, "ipv4");
  // The same ranges reached through NAT64.
  reserved.addSubnet(`64:ff9b::${network}`, 96 + prefix, "ipv6");
}
reserved.addSubnet("2001::", 32, "ipv6"); // Teredo
reserved.addSubnet("2001:db8::", 32, "ipv6"); // documentation
reserved.addSubnet("2002::", 16, "ipv6"); // 6to4

const routableV6 = new BlockList();
routableV6.addSubnet("2000::", 3, "ipv6");
routableV6.addSubnet("64:ff9b::", 96, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return !reserved.check(ip, "ipv4");
  return version === 6 && routableV6.check(ip, "ipv6") && !reserved.check(ip, "ipv6");
}

const blocked = () => Object.assign(new Error("Blocked: private or local address"), { code: "PRIVATE_ADDRESS" });

// Checking inside the lookup of the connection itself leaves no room for DNS rebinding.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "");
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) return callback(blocked(), "");
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** Requests the headers of a public web address. Redirects are not followed. */
export function head(url: URL, timeout: number): Promise<{ status: number; location?: string }> {
  return new Promise((done, fail) => {
    if (url.protocol !== "http:" && url.protocol !== "https:") return fail(new Error("Not a web address"));
    // IP literals are connected to without a lookup, so check them here.
    const literal = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(literal) && !isPublicAddress(literal)) return fail(blocked());
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const options = {
      agent: false,
      lookup: publicLookup,
      signal: AbortSignal.timeout(timeout),
      headers: { accept: "*/*", "user-agent": "domain-toolkit" },
    };
    request(url, options, (response) => {
      done({ status: response.statusCode ?? 0, location: response.headers.location });
      response.destroy();
    })
      .on("error", fail)
      .end();
  });
}
