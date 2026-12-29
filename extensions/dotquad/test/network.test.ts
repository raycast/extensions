import type { Lookup } from "@dotquad/net";
import { expect, it } from "vitest";
import { addressBlock, linkText, linkVerdict } from "../src/lib/link-check";
import { localRows, parsePorts, parseState, pickAddresses } from "../src/lib/local-network";
import type { LinkCheck } from "../src/lib/types";
import { combineVpn } from "../src/lib/vpn";

const STATE = `<dictionary> {
  PrimaryInterface : en0
  PrimaryService : 0000
  Router : 192.168.1.1
}
  No such key
<dictionary> {
  SearchDomains : <array> {
    0 : localdomain
  }
  ServerAddresses : <array> {
    0 : 192.168.1.1
    1 : 2001:db8::53
  }
}`;

it("reads what macOS reports", () => {
  expect(parseState(STATE)).toEqual({
    primary: "en0",
    router: "192.168.1.1",
    dns: ["192.168.1.1", "2001:db8::53"],
  });
  expect(parseState("  No such key\n")).toEqual({ primary: null, router: null, dns: [] });
  const ports = "\nHardware Port: Wi-Fi\nDevice: en0\nEthernet Address: 00:00\n";
  expect(parsePorts(ports, "en0")).toBe("Wi-Fi");
  expect(parsePorts(ports, "en1")).toBeNull();
});

it("leaves out self-assigned, link-local and unique-local addresses", () => {
  const of = (...list: string[]) =>
    pickAddresses(
      list.map((address) => ({ address, family: "", internal: address === "127.0.0.1" })),
    );
  expect(of("127.0.0.1", "169.254.1.1", "192.168.1.20", "fe80::1%en0", "fd00::1")).toEqual({
    ipv4: "192.168.1.20",
    ipv6: null,
  });
  expect(of("fe80::1", "2001:db8::20").ipv6).toBe("2001:db8::20");
});

const local = {
  interface: "en0",
  kind: "Wi-Fi",
  ipv4: "192.168.1.20",
  ipv6: null,
  router: "192.168.1.1",
  dns: ["192.168.1.1"],
  tunnel: null,
};
const me = (privacy: object | null) =>
  ({ privacy, network: { org: "Example Net" } }) as unknown as Lookup;
const none = { vpn: false, proxy: false, tor: false, hosting: false, provider: null, relay: null };

it("calls it a VPN when either check does, and unknown when neither could say", () => {
  expect(combineVpn({ ...local, tunnel: "utun4" }, me(none)).vpn).toBe(true);
  expect(combineVpn(local, me({ ...none, vpn: true })).vpn).toBe(true);
  expect(combineVpn(local, me({ ...none, relay: "Cloudflare WARP" })).vpn).toBe(true);
  expect(combineVpn(local, me(none)).vpn).toBe(false);
  expect(combineVpn(local, null)).toMatchObject({ vpn: null, note: expect.any(String) });
});

it("shows the local network", () => {
  expect(localRows(local).map((r) => `${r.label}: ${r.value}`)).toEqual([
    "VPN on this Mac: Not detected",
    "Connection: Wi-Fi (en0)",
    "Local IP: 192.168.1.20",
    "Router: 192.168.1.1",
    "DNS server: 192.168.1.1",
  ]);
});

it("lists a link's worst sign first, and never calls it safe", () => {
  const check: LinkCheck = {
    url: "https://example.com/",
    final: { url: "https://example.net/", domain: "example.net", status: 200 },
    redirects: [],
    signals: [
      { id: "a", level: "good", title: "Old", detail: "Fine." },
      { id: "b", level: "danger", title: "Lookalike", detail: "Bad." },
    ],
    verdict: "warning_signs",
  };
  expect(linkText(check).split("\n").slice(1)).toEqual([
    "Goes to: https://example.net/",
    "- Lookalike. Bad.",
    "- Old. Fine.",
  ]);
  expect(linkVerdict(check)).toEqual({ title: "Warning signs", detail: "Lookalike. Bad." });
  const dead = { ...check, final: { ...check.final, status: null } };
  expect(linkText(dead)).toContain("Nothing answered at: https://example.net/");
  expect(linkVerdict({ ...check, verdict: "no_warning_signs" }).detail).toContain("guarantee");
});

it("shows an address as text that can't break out of its block", () => {
  expect(addressBlock("https://example.com/a")).toBe("```\nhttps://example.com/a\n```");
  expect(addressBlock("https://example.com/\n```[x](https://a.example)").split("\n")).toHaveLength(
    3,
  );
});
