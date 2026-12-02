import { describe, expect, test } from "bun:test";

import { chooseLoginCode, focusedTabUrl, loginCodeOf, siteOf, tabSiteOf, type LoginCode } from "./login-code-choice";

const mailbox = { id: "mbx_1", email: "me@acme.test" };

function code(id: string, address: string): LoginCode {
  const message = {
    id,
    from: [{ name: null, email: address }],
    received_at: "2026-11-30T10:00:00Z",
    verification_code: id,
  };
  const found = loginCodeOf(message, mailbox);
  if (!found) throw new Error(`No login code in ${id}`);
  return found;
}

describe("siteOf", () => {
  test("uses the public suffix list, private suffixes included", () => {
    expect(siteOf("alpha.github.io")).toBe("alpha.github.io");
    expect(siteOf("accounts.example.co.uk")).toBe("example.co.uk");
    expect(siteOf("Mail.Example.com.")).toBe("example.com");
  });
});

describe("chooseLoginCode", () => {
  test("never copies another github.io site's code", () => {
    const codes = [code("beta", "noreply@beta.github.io"), code("alpha", "noreply@alpha.github.io")];
    expect(chooseLoginCode(codes, tabSiteOf("https://alpha.github.io/login"))).toEqual({
      kind: "one",
      code: codes[1],
    });
  });

  test("matches a sender on another host of the same site", () => {
    const codes = [code("other", "no-reply@other.test"), code("acme", "no-reply@mail.acme.co.uk")];
    expect(chooseLoginCode(codes, tabSiteOf("https://accounts.acme.co.uk"))).toEqual({ kind: "one", code: codes[1] });
  });

  test("prefers the exact host over the rest of the site", () => {
    const codes = [code("site", "no-reply@mail.acme.test"), code("host", "no-reply@login.acme.test")];
    expect(chooseLoginCode(codes, tabSiteOf("https://login.acme.test"))).toEqual({ kind: "one", code: codes[1] });
  });

  test("opens the list when different senders match the tab equally", () => {
    const codes = [code("a", "security@acme.test"), code("b", "no-reply@acme.test")];
    expect(chooseLoginCode(codes, tabSiteOf("https://www.acme.test"))).toEqual({ kind: "several" });
  });

  test("without a tab, copies one sender's newest code and lists several senders", () => {
    const one = [code("new", "a@acme.test"), code("old", "a@acme.test")];
    expect(chooseLoginCode(one, null)).toEqual({ kind: "one", code: one[0] });
    expect(chooseLoginCode([code("a", "a@acme.test"), code("b", "b@other.test")], null)).toEqual({ kind: "several" });
    expect(chooseLoginCode([], null)).toEqual({ kind: "none" });
  });
});

describe("loginCodeOf", () => {
  test("reads the sender's lower-case address, host and site", () => {
    expect(code("123456", "No-Reply@Accounts.Example.co.uk")).toMatchObject({
      senderAddress: "no-reply@accounts.example.co.uk",
      senderHost: "accounts.example.co.uk",
      senderSite: "example.co.uk",
      mailboxEmail: "me@acme.test",
    });
  });

  test("skips a message without a code, and one the mailbox sent itself", () => {
    const from = [{ name: null, email: "noreply@example.com" }];
    expect(loginCodeOf({ id: "eml_1", from, received_at: "2026-11-30T10:00:00Z" }, mailbox)).toBeNull();
    const own = {
      id: "eml_2",
      from: [{ name: null, email: "ME@acme.test" }],
      received_at: "2026-11-30T10:00:00Z",
      verification_code: "123456",
    };
    expect(loginCodeOf(own, mailbox)).toBeNull();
  });
});

describe("focusedTabUrl", () => {
  test("takes the only active tab", () => {
    expect(
      focusedTabUrl(
        [
          { url: "https://a.test", active: true },
          { url: "https://b.test", active: false },
        ],
        null,
      ),
    ).toBe("https://a.test");
  });

  test("tells the focused window's tab apart by its title, and gives up on a tie", () => {
    const tabs = [
      { url: "https://a.test", title: "A", active: true },
      { url: "https://b.test", title: "B", active: true },
    ];
    expect(focusedTabUrl(tabs, "B")).toBe("https://b.test");
    expect(focusedTabUrl(tabs, null)).toBeNull();
    expect(focusedTabUrl([...tabs, { url: "https://c.test", title: "B", active: true }], "B")).toBeNull();
  });
});
