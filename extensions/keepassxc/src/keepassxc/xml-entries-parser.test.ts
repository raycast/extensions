import { execFileSync } from "child_process";
import path from "path";
import { beforeAll, describe, expect, it } from "vitest";

import { getTotpCode } from "./totp";
import { compareEntries, type Entry, parseXmlEntries, parseXmlGroups } from "./xml-entries-parser";

// the fake database, built from `test-database.xml`. To regenerate it:
// keepassxc-cli import -p test/fixtures/test-database.xml test/fixtures/test-database.kdbx
const DATABASE = path.join(__dirname, "../../test/fixtures/test-database.kdbx");
const PASSWORD = "test";

const cli = (args: string[]): string =>
  // stderr is piped to keep KeePassXC's warnings out of the test output (it still ends up in the error on failure)
  execFileSync("keepassxc-cli", args, { input: `${PASSWORD}\n`, encoding: "utf8", stdio: "pipe" });

// parses a single entry from the given `<String>` fields, in a minimal export
const parseEntry = (strings: Record<string, string>): Entry => {
  const fields = Object.entries(strings).map(
    ([key, value]) => `<String><Key>${key}</Key><Value>${value}</Value></String>`,
  );
  return parseXmlEntries(
    `<KeePassFile><Root><Group><UUID>AAAAAAAAAAAAAAAAAAAAAQ==</UUID><Entry>${fields.join("")}</Entry></Group></Root></KeePassFile>`,
  )[0];
};

describe("parseXmlEntries", () => {
  let entries: Entry[];
  const find = (title: string, group: string) =>
    entries.find((entry) => entry.title === title && entry.group === group);

  beforeAll(() => {
    entries = parseXmlEntries(cli(["export", "-q", "-f", "xml", DATABASE]));
  });

  it("lists the searchable entries, sorted by title then username", () => {
    expect(entries.map((entry) => [entry.group, entry.title, entry.username])).toEqual([
      [
        "Personal/Banking/A Very Long Group Name For The Credit Cards",
        "A Very Long Title To Check How The List Cuts It When There Is No Room Left",
        "a.very.long.username@a-very-long-domain.example.com",
      ],
      ["Personal/Banking", "Bank", "12345678"],
      ["Personal", "Email", "jane.doe@example.com"],
      ["Personal", "Legacy TOTP", "legacy.user"],
      ["Work", "References", "jane.doe@example.com"],
      ["", "Root Entry", "root.user"],
      ["Personal/Banking", "Shared", "bank.shared"],
      ["Work", "Shared", "work.shared"],
      ["Work", "Shared", ""],
      ["Archived/Visible", "Visible Entry", "visible.user"],
    ]);
  });

  it("leaves out the groups whose search is disabled, directly or inherited", () => {
    expect(find("Archived Entry", "Archived")).toBeUndefined();
    expect(find("Old Entry", "Archived/Old")).toBeUndefined();
  });

  it("leaves out the recycle bin", () => {
    expect(find("Deleted Entry", "Recycle Bin")).toBeUndefined();
  });

  it("leaves out the previous versions of an entry", () => {
    expect(entries.some((entry) => entry.password === "old-password")).toBe(false);
  });

  it("reads every field of an entry", () => {
    expect(find("Email", "Personal")).toEqual({
      uuid: expect.stringMatching(/^[0-9a-f]{32}$/),
      group: "Personal",
      title: "Email",
      username: "jane.doe@example.com",
      password: "current-password",
      url: "https://mail.example.com",
      notes: "Line one, with a comma\nLine \"two\" with quotes\nLine three: & <tag> 'single'",
      totpUrl: "otpauth://totp/Example:jane?secret=JBSWY3DPEHPK3PXP&period=30&digits=6&issuer=Example",
      expiryTime: "",
    });
  });

  // the expiry time of `Email` is in the past too, but it doesn't expire
  it("reads the expiry time of the entries that expire only", () => {
    expect(find("Legacy TOTP", "Personal")?.expiryTime).toBe("2020-01-01T00:00:00Z");
    expect(find("Email", "Personal")?.expiryTime).toBe("");
    expect(parseEntry({ Title: "Without Times" }).expiryTime).toBe("");
  });

  // KDBX 4 databases write the seconds since 0001-01-01 in base64, KDBX 3.1 ones (the fixture) ISO dates
  it("reads the expiry time of a KDBX 4 database", () => {
    const [entry] = parseXmlEntries(
      "<KeePassFile><Root><Group><UUID>AAAAAAAAAAAAAAAAAAAAAQ==</UUID><Entry><Times><ExpiryTime>H9Dk4A4AAAA=</ExpiryTime><Expires>True</Expires></Times></Entry></Group></Root></KeePassFile>",
    );
    expect(entry.expiryTime).toBe("2025-12-29T19:40:15.000Z");
  });

  it("keeps the values as they are", () => {
    const bank = find("Bank", "Personal/Banking");
    expect(bank?.password).toBe('  spaces around, "quotes" & commas  ');
    expect(bank?.url).toBe("https://bank.example.com/login?a=1&b=2");
    expect(find("Shared", "Personal/Banking")?.password).toBe("0042");
  });

  // `show -t` prints the current code: both sides may disagree when run across a period boundary
  it.each(["Personal/Email", "Personal/Legacy TOTP"])(
    "generates the same TOTP code as KeePassXC for %s",
    (entryPath) => {
      const [group, title] = [path.dirname(entryPath), path.basename(entryPath)];
      expect(getTotpCode(find(title, group)?.totpUrl ?? "")).toBe(
        cli(["show", "-q", "-t", DATABASE, entryPath]).trim(),
      );
    },
  );

  // the entry references fields of others (one in a hidden group, one missing), and its own username
  it.each([
    ["username", "UserName"],
    ["password", "Password"],
    ["url", "URL"],
    ["notes", "Notes"],
  ] as const)("resolves the placeholders of the field %s as KeePassXC does (%s)", (field, attribute) => {
    const expected = cli(["show", "-q", "-a", attribute, DATABASE, "Work/References"]).replace(/\n$/, "");
    expect(find("References", "Work")?.[field]).toBe(expected);
  });

  it("uses empty strings for the missing fields", () => {
    expect(find("Visible Entry", "Archived/Visible")).toMatchObject({ password: "", url: "", notes: "", totpUrl: "" });
  });

  // KeePassXC writes the characters it can't keep in XML as numeric entities
  it("decodes the XML entities, keeping the unknown ones", () => {
    expect(parseEntry({ Title: "&#65;&#x42;&amp;&unknown;" }).title).toBe("AB&&unknown;");
  });

  it("uses the default period and digits for a TOTP without settings (KeePassXC < 2.6)", () => {
    expect(parseEntry({ Title: "Legacy", "TOTP Seed": "JBSWY3DPEHPK3PXP" }).totpUrl).toContain("&period=30&digits=6");
  });
});

describe("compareEntries", () => {
  it("sorts the entries with the same title by username, those without username last", () => {
    const entries = ["", "bob", "alice"].map((username) => ({ ...parseEntry({ Title: "Shared" }), username }));
    expect(entries.sort(compareEntries).map(({ username }) => username)).toEqual(["alice", "bob", ""]);
  });
});

describe("parseXmlGroups", () => {
  it("lists every group with the titles of its entries, without the recycle bin", () => {
    const groups = parseXmlGroups(cli(["export", "-q", "-f", "xml", DATABASE]));
    expect(groups.map(({ path }) => path)).toEqual([
      "",
      "Personal",
      "Personal/Banking",
      "Personal/Banking/A Very Long Group Name For The Credit Cards",
      "Work",
      "Archived",
      "Archived/Old",
      "Archived/Visible",
    ]);
    expect(groups.find(({ path }) => path === "Work")?.titles).toEqual(["Shared", "Shared", "References"]);
  });
});
