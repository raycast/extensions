import { expect, test } from "bun:test";
import { generateValue } from "../src/lib/generate";
import { commandScript } from "../src/lib/script";
import { groupByFolder, secretReference } from "../src/lib/selection";
import { expiryNotice, fieldLabel, toVaultInput } from "../src/lib/vault";

test("generates values with every character class", () => {
  expect(generateValue("token")).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z0-9]{40}$/);
  expect(generateValue("password")).toMatch(/^(?=.*[^A-Za-z0-9])[^\s"'`$|\\]{24}$/);
});

test("quotes every argument of a terminal script", () => {
  expect(commandScript("/a b/relic", ["vault", "it's"])).toContain(
    String.raw`exec '/a b/relic' 'vault' 'it'\''s'`,
  );
});

test("writes references the CLI can resolve", () => {
  expect(secretReference("production", null, "KEY")).toBe("${{ production.KEY }}");
  expect(secretReference("production", "api", "KEY")).toBe("${{ production.api/KEY }}");
});

test("puts secrets without a folder first", () => {
  const groups = groupByFolder([{ folder: "web" }, { folder: null }, { folder: "api" }]);
  expect(groups.map(([folder]) => folder)).toEqual(["", "api", "web"]);
});

test("shows an expiry only when it needs attention", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  const notice = (expiresAt: string | null, certificateUnreadable = false) =>
    expiryNotice({ expiresAt, certificateUnreadable }, now)?.text;
  expect(notice(null)).toBeUndefined();
  expect(notice("2026-06-01T00:00:00.000Z")).toBeUndefined();
  expect(notice("2026-01-11T00:00:00.000Z")).toBe("Expires in 10d");
  expect(notice("2026-01-01T06:00:00.000Z")).toBe("Expires within a day");
  expect(notice("2025-12-31T00:00:00.000Z")).toBe("Expired");
  expect(notice(null, true)).toBe("Unreadable");
});

test("sends only the fields a kind accepts", () => {
  const values = {
    name: " Site ",
    username: "sam",
    value: " keep spaces ",
    url: "https://example.com",
    expiresAt: new Date("2027-01-31T00:00:00Z"),
  };
  expect(toVaultInput({ ...values, kind: "login" })).toEqual({
    kind: "login",
    name: "Site",
    fields: {
      username: "sam",
      password: " keep spaces ",
      url: "https://example.com",
      expires_at: "2027-01-31T00:00:00.000Z",
    },
  });
  expect(toVaultInput({ ...values, kind: "note" }).fields).toEqual({ body: " keep spaces " });
  expect(Object.keys(toVaultInput({ ...values, kind: "secret" }).fields)).toEqual([
    "value",
    "expires_at",
  ]);
});

test("labels vault fields", () => {
  expect(fieldLabel("private_key")).toBe("Private Key");
  expect(fieldLabel("url")).toBe("URL");
});
