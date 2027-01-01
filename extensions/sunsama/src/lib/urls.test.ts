import { describe, expect, it } from "vitest";
import { isOnSite, taskUrl, taskWebUrl, webUrl, workspaceSlug } from "./urls";

describe("webUrl", () => {
  it("accepts web addresses", () => {
    expect(webUrl("https://trello.com/c/a?b=1#c")?.href).toBe(
      "https://trello.com/c/a?b=1#c",
    );
    expect(webUrl("HTTP://example.com")?.href).toBe("http://example.com/");
  });

  it("refuses anything else", () => {
    for (const address of [
      undefined,
      "",
      "trello.com/c/a",
      "file:///C:/Windows/System32/calc.exe",
      "javascript:alert(1)",
      "ms-settings:",
      "raycast://extensions/a/b/c",
    ]) {
      expect(webUrl(address), address).toBeUndefined();
    }
  });
});

describe("isOnSite", () => {
  it("matches the site and its subdomains only", () => {
    const on = (url: string) => isOnSite(new URL(url), "todoist.com");
    expect(on("https://todoist.com/app")).toBe(true);
    expect(on("https://app.todoist.com/app")).toBe(true);
    expect(on("https://nottodoist.com/app")).toBe(false);
    expect(on("https://example.com/todoist.com/task/1")).toBe(false);
  });
});

describe("workspaceSlug", () => {
  it("reads the slug out of a full task URL", () => {
    expect(
      workspaceSlug("https://app.sunsama.com/group/devin_green?taid=abc123"),
    ).toBe("devin_green");
  });

  it("reads it out of a workspace URL, with or without a trailing slash", () => {
    expect(workspaceSlug("https://app.sunsama.com/group/devin_green")).toBe(
      "devin_green",
    );
    expect(workspaceSlug("https://app.sunsama.com/group/devin_green/")).toBe(
      "devin_green",
    );
  });

  it("accepts a bare slug", () => {
    expect(workspaceSlug("devin_green")).toBe("devin_green");
    expect(workspaceSlug("  devin_green  ")).toBe("devin_green");
  });

  it("returns null when there is nothing usable", () => {
    expect(workspaceSlug("")).toBeNull();
    expect(workspaceSlug(undefined)).toBeNull();
    expect(workspaceSlug("   ")).toBeNull();
    // A URL that isn't a workspace link has no slug to take.
    expect(workspaceSlug("https://app.sunsama.com/")).toBeNull();
  });
});

describe("taskWebUrl", () => {
  it("points at the task in its workspace", () => {
    expect(taskWebUrl("devin_green", "6a9197ae879635000195c73f")).toBe(
      "https://app.sunsama.com/group/devin_green?taid=6a9197ae879635000195c73f",
    );
  });
});

describe("taskUrl", () => {
  it("uses the web link by default", () => {
    expect(taskUrl("abc123", "devin_green", false)).toBe(
      "https://app.sunsama.com/group/devin_green?taid=abc123",
    );
  });

  it("has no web link without a workspace", () => {
    expect(taskUrl("abc123", null, false)).toBeUndefined();
  });

  it("uses the deep link when asked, workspace or not", () => {
    expect(taskUrl("abc123", null, true)).toBe(
      "sunsama://action/details/abc123",
    );
    expect(taskUrl("abc123", "devin_green", true)).toBe(
      "sunsama://action/details/abc123",
    );
  });
});
