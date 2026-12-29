import { describe, expect, it } from "vitest";
import {
  dmUrl,
  isValidThreadId,
  isValidUsername,
  normalizeThreadId,
  normalizeUsername,
  profileUrl,
  resolveDirectTarget,
  threadUrl,
} from "../src/instagram";

describe("normalizeUsername", () => {
  it("accepts plain usernames and strips @", () => {
    expect(normalizeUsername("RaycastHQ")).toBe("raycasthq");
    expect(normalizeUsername("@RaycastHQ")).toBe("raycasthq");
    expect(normalizeUsername("  @@demo.user  ")).toBe("demo.user");
  });

  it("parses profile URLs with query strings and trailing slashes", () => {
    expect(
      normalizeUsername("https://www.instagram.com/demo.user/?igsh=abc"),
    ).toBe("demo.user");
    expect(normalizeUsername("instagram.com/demo.user/")).toBe("demo.user");
    expect(normalizeUsername("https://m.instagram.com/demo.user")).toBe(
      "demo.user",
    );
    expect(normalizeUsername("https://ig.me/m/demo.user")).toBe("demo.user");
  });

  it("keeps usernames intact when they resemble hosts or routes", () => {
    for (const name of ["ig.melody", "instagram.company", "m", "p"]) {
      expect(normalizeUsername(name)).toBe(name);
      expect(normalizeUsername(dmUrl(name))).toBe(name);
    }
    expect(normalizeUsername("https://www.instagram.com/m/")).toBe("m");
  });

  it("rejects unrelated hosts and malformed links", () => {
    for (const link of [
      "https://instagram.comexample.org/user",
      "instagram.com.example.org/direct/t/1234567890/",
      "https://ig.meexample.org/m/user",
      "https://instagram.com@other.example/user",
      "https://ig.me/m/",
      "https://instagram.com/direct/t/1234567890/extra",
    ]) {
      expect(resolveDirectTarget(link)).toBeUndefined();
    }
  });

  it("rejects reserved Instagram paths for username extraction", () => {
    expect(normalizeUsername("https://www.instagram.com/direct/inbox/")).toBe(
      undefined,
    );
    expect(normalizeUsername("https://www.instagram.com/p/ABC123/")).toBe(
      undefined,
    );
    expect(normalizeUsername("https://www.instagram.com/reel/ABC123/")).toBe(
      undefined,
    );
    expect(normalizeUsername("https://www.instagram.com/explore/tags/x")).toBe(
      undefined,
    );
  });

  it("rejects invalid usernames", () => {
    expect(normalizeUsername("")).toBe(undefined);
    expect(normalizeUsername("   ")).toBe(undefined);
    expect(normalizeUsername(".leading")).toBe(undefined);
    expect(normalizeUsername("trailing.")).toBe(undefined);
    expect(normalizeUsername("has..dots")).toBe(undefined);
    expect(normalizeUsername("has space")).toBe(undefined);
    expect(normalizeUsername("a".repeat(31))).toBe(undefined);
    expect(normalizeUsername("bad/name")).toBe(undefined);
  });

  it("takes the first path segment for profile subpaths", () => {
    expect(
      normalizeUsername("https://www.instagram.com/demo.user/reels/"),
    ).toBe("demo.user");
  });
});

describe("normalizeThreadId", () => {
  it("parses group thread URLs and bare IDs", () => {
    expect(
      normalizeThreadId("https://www.instagram.com/direct/t/123456789012345/"),
    ).toBe("123456789012345");
    expect(
      normalizeThreadId(
        "https://www.instagram.com/direct/t/9876543210/?entry=ig",
      ),
    ).toBe("9876543210");
    expect(normalizeThreadId("123456789012345")).toBe("123456789012345");
  });

  it("rejects non-thread values", () => {
    expect(normalizeThreadId("demo.user")).toBe(undefined);
    expect(normalizeThreadId("https://www.instagram.com/demo.user/")).toBe(
      undefined,
    );
    expect(normalizeThreadId("12")).toBe(undefined);
    expect(normalizeThreadId("")).toBe(undefined);
  });
});

describe("resolveDirectTarget", () => {
  it("treats bare and # IDs as threads while preserving explicit numeric usernames", () => {
    const id = "00123456789012345678";
    for (const query of [id, "#" + id, threadUrl(id)]) {
      expect(resolveDirectTarget(query)).toEqual({
        kind: "group",
        threadId: id,
        url: threadUrl(id),
      });
    }
    for (const query of ["@" + id, profileUrl(id), dmUrl(id)]) {
      expect(resolveDirectTarget(query)).toEqual({
        kind: "user",
        username: id,
        url: dmUrl(id),
      });
    }
  });

  it("opens DMs for usernames and threads for group IDs", () => {
    expect(resolveDirectTarget("@demo.user")).toEqual({
      kind: "user",
      username: "demo.user",
      url: "https://ig.me/m/demo.user",
    });
    expect(
      resolveDirectTarget("https://www.instagram.com/direct/t/12345678901/"),
    ).toEqual({
      kind: "group",
      threadId: "12345678901",
      url: "https://www.instagram.com/direct/t/12345678901/",
    });
  });
});

describe("validators and url helpers", () => {
  it("checks username and thread id rules", () => {
    expect(isValidUsername("ok_user.1")).toBe(true);
    expect(isValidUsername(".bad")).toBe(false);
    expect(isValidThreadId("12345")).toBe(true);
    expect(isValidThreadId("abc")).toBe(false);
  });

  it("builds public deep links", () => {
    expect(dmUrl("demo.user")).toBe("https://ig.me/m/demo.user");
    expect(profileUrl("demo.user")).toBe(
      "https://www.instagram.com/demo.user/",
    );
    expect(threadUrl("12345678901")).toBe(
      "https://www.instagram.com/direct/t/12345678901/",
    );
  });
});
