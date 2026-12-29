import type { Lookup } from "@dotquad/net";
import { describe, expect, it } from "vitest";
import { links } from "../src/lib/links";
import { parseQuery } from "../src/lib/query";
import { fixFirst, plain, problemCount, reportText } from "../src/lib/report";
import { addressRows, domainRows, privacyLabel, reservedRange, subnetRows } from "../src/lib/rows";
import type { Report } from "../src/lib/types";

describe("parseQuery", () => {
  it.each([
    ["8.8.8.8", "ip", "8.8.8.8"],
    ["  8.8.8.8. ", "ip", "8.8.8.8"],
    ["8.8.8.8:443", "ip", "8.8.8.8"],
    ["2001:DB8::1", "ip", "2001:db8::1"],
    ["[2001:db8::1]:443", "ip", "2001:db8::1"],
    ["https://1.1.1.1/dns-query", "ip", "1.1.1.1"],
    ["Example.com", "domain", "example.com"],
    ["example.com.", "domain", "example.com"],
    ["example.com:8443", "domain", "example.com"],
    ["example.com/path?q=1", "domain", "example.com"],
    ["https://www.example.com/a?b=c#d", "domain", "www.example.com"],
    ["münchen.de", "domain", "xn--mnchen-3ya.de"],
    ["as15169", "asn", "AS15169"],
    ["10.0.0.0/22", "cidr", "10.0.0.0/22"],
  ])("%s is %s", (text, kind, value) => {
    expect(parseQuery(text)).toEqual({ kind, value });
  });

  it.each(["", "hello", "1234", "1.5", "10/8", "two words.com", "8.8.8", "999.1.1.1"])(
    "%s isn't something to look up",
    (text) => expect(parseQuery(text)).toBeNull(),
  );
});

const lookup: Lookup = {
  ip: "203.0.113.42",
  version: 4,
  hostname: null,
  location: {
    city: "Newark",
    region: "New Jersey",
    country: "US",
    postal: null,
    latitude: null,
    longitude: null,
    timezone: "America/New_York",
    accuracy_km: null,
  },
  network: { asn: 64500, org: "Example Net", prefix: "203.0.113.0/24", type: "isp" },
  privacy: { vpn: false, proxy: false, tor: false, hosting: false, provider: null },
  sources: {
    location: { name: "DB-IP City Lite", license: null, updated: null },
    country: null,
    timezone: null,
    network: { name: "IPinfo Lite", license: null, updated: null },
    hostname: null,
    privacy: null,
  },
};

describe("address rows", () => {
  it("shows each field with its source, and leaves out empty ones", () => {
    const rows = addressRows(lookup);
    expect(rows.find((r) => r.id === "location")).toMatchObject({
      value: "Newark, New Jersey, United States",
      source: "DB-IP City Lite",
    });
    expect(rows.find((r) => r.id === "asn")?.lookUp).toBe("AS64500");
    expect(rows.some((r) => r.id === "hostname")).toBe(false);
    expect(rows.find((r) => r.id === "privacy")?.flag).toBe(false);
  });

  it("names a VPN, a relay and an address that wasn't checked", () => {
    const p = lookup.privacy!;
    expect(privacyLabel({ ...p, vpn: true, hosting: true, provider: "Example" })).toBe(
      "VPN, Hosting (Example)",
    );
    expect(privacyLabel({ ...p, hosting: true, relay: "iCloud Private Relay" } as typeof p)).toBe(
      "iCloud Private Relay",
    );
    expect(privacyLabel(null)).toBe("Not checked");
  });
});

describe("ranges", () => {
  it("knows private addresses without a request", () => {
    expect(reservedRange("10.0.0.1")).toBe("Private (RFC 1918)");
    expect(reservedRange("8.8.8.8")).toBeNull();
    expect(reservedRange("2606:4700::1111")).toBeNull();
  });

  it("works out a range", () => {
    const value = (id: string) => subnetRows("10.0.1.9/22").find((r) => r.id === id)?.value;
    expect(value("network")).toBe("10.0.0.0/22");
    expect(value("first")).toBe("10.0.0.1");
    expect(value("last")).toBe("10.0.3.254");
    expect(value("hosts")).toBe("1,022");
    expect(value("wildcard")).toBe("0.0.3.255");
  });
});

describe("domain rows", () => {
  const whois = {
    name: null,
    holder: null,
    registrar: { name: "Example Registrar" },
    dates: { registered: "1995-08-14T04:00:00Z", expires: null },
    abuse_email: null,
    age: { level: "danger" as const, title: "Registered 3 days ago", detail: "" },
  };

  it("sorts mail servers, drops a null MX and flags a young domain", () => {
    const rows = domainRows("example.com", {
      whois,
      dns: {
        records: {
          A: [{ address: "192.0.2.1" }],
          AAAA: [],
          MX: [
            { priority: 20, exchange: "b.example" },
            { priority: 0, exchange: "" },
            { priority: 10, exchange: "a.example" },
          ],
          NS: [],
        },
      },
    });
    expect(rows.filter((r) => r.label === "Mail server").map((r) => r.value)).toEqual([
      "a.example",
      "b.example",
    ]);
    expect(rows.find((r) => r.id === "age")?.flag).toBe(true);
    expect(rows.find((r) => r.id === "registered")?.value).toBe("August 14, 1995");
  });

  it("says when half of it couldn't be checked", () => {
    const rows = domainRows("example.com", { whois, dns: null });
    expect(rows.find((r) => r.id === "dns")?.value).toBe("Couldn't be checked");
  });
});

describe("report", () => {
  const report: Report = {
    domain: "example.com",
    grade: "C",
    score: 76,
    problems: 1,
    sections: [
      {
        id: "email",
        title: "Email",
        status: "ok",
        grade: "A",
        summary: "",
        findings: [
          { id: "ok", level: "pass", title: "SPF set", detail: "Good.", points: 0 },
          { id: "rua", level: "warn", title: "No reports", detail: "Add rua=<you>.", points: 3 },
        ],
      },
    ],
  };

  it("copies only the problems", () => {
    expect(reportText(report)).toBe(
      "example.com: C, 1 problem\n\nEmail: A\n- No reports. Add rua=<you>.",
    );
    expect(problemCount(0)).toBe("No problems found");
  });

  it("puts the costliest problems first, three at most", () => {
    const findings = [3, 20, 10, 15].map((points) => ({
      id: String(points),
      level: "fail" as const,
      title: "",
      detail: "",
      points,
    }));
    const sections = [{ ...report.sections[0], findings }];
    expect(fixFirst({ ...report, sections }).map((f) => f.points)).toEqual([20, 15, 10]);
    expect(fixFirst(report).map((f) => f.id)).toEqual(["rua"]);
  });

  it("never makes an address in the text clickable", () => {
    expect(plain("www.example.com")).toBe("www\\.example\\.com");
    expect(plain("https://a.example")).toBe("https\\://a\\.example");
  });

  it("keeps placeholders visible in Markdown", () => {
    expect(plain("rua=mailto:<an_address>")).toBe("rua=mailto\\:\\<an\\_address\\>");
  });
});

it("tags links to dotquad.app", () => {
  expect(links.asn("AS15169")).toBe("https://dotquad.app/asn/15169?ref=raycast");
  expect(links.report("example.com")).toBe("https://dotquad.app/check/example.com?ref=raycast");
});
