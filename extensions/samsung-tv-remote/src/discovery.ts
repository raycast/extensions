import { createSocket } from "node:dgram";
import { isIPv4 } from "node:net";
export function local(ip: string) {
  return isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}
export function discover() {
  return new Promise<string[]>((resolve) => {
    const socket = createSocket("udp4"),
      found = new Set<string>();
    const timer = setTimeout(finish, 2800);
    function finish() {
      clearTimeout(timer);
      socket.close();
      resolve([...found]);
    }
    socket.once("error", finish);
    socket.on("message", (packet, peer) => {
      if (local(peer.address) && /samsung/i.test(packet.toString()))
        found.add(peer.address);
    });
    const request = [
      "M-SEARCH * HTTP/1.1",
      "HOST: 239.255.255.250:1900",
      'MAN: "ssdp:discover"',
      "MX: 2",
      "ST: urn:schemas-upnp-org:device:MediaRenderer:1",
      "",
      "",
    ].join("\r\n");
    socket.send(request, 1900, "239.255.255.250");
  });
}

// Read public metadata only from the responding address, never a redirect.
export async function tvName(ip: string) {
  if (!local(ip)) return ip;
  try {
    const response = await fetch("http://" + ip + ":8001/api/v2/", {
      redirect: "error",
      signal: AbortSignal.timeout(1800),
    });
    if (!response.ok) return ip;
    const info = await response.json();
    const clean = (v: unknown) =>
      typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    const model = clean(info.device?.modelName);
    const name = [info.device?.name, info.name]
      .map(clean)
      .find((n) => n && !/^(samsung( smart)? tv|tv)$/i.test(n));
    return name || (model ? "Samsung " + model : ip);
  } catch {
    return ip;
  }
}
