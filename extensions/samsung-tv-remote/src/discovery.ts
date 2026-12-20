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
