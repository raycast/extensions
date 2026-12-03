import { describe, expect, it } from "vitest";
import { mapApplications } from "../src/discovery/application-mapping";

const exists = (path: string) => path.startsWith("/Applications/");

describe("application mapping", () => {
  it("normalizes, de-duplicates and sorts applications", () => {
    const result = mapApplications(
      [
        { name: "Zen", path: "/Applications/Zen.app", bundleId: "app.zen-browser.zen" },
        { name: "ChatGPT", path: "/Applications/ChatGPT.app", bundleId: "com.openai.codex" },
        { name: "ChatGPT duplicate", path: "/Applications/ChatGPT copy.app", bundleId: "com.openai.codex" },
        { name: "Claude", path: "/Applications/Claude.app", bundleId: "com.anthropic.claudefordesktop" },
      ],
      exists,
    );
    expect(result.applications.map((app) => app.name)).toEqual(["ChatGPT", "Claude", "Zen"]);
    expect(result.warnings).toEqual([]);
  });

  it("keeps the localized name and falls back to the bundle file name", () => {
    const result = mapApplications(
      [
        { name: "", path: "/Applications/My App.app", localizedName: "Mon App" },
        { name: "", path: "/Applications/Other.app" },
      ],
      exists,
    );
    expect(result.applications.find((app) => app.path === "/Applications/My App.app")?.name).toBe("Mon App");
    expect(result.applications.find((app) => app.path === "/Applications/Other.app")?.name).toBe("Other");
  });

  it("skips invalid, relative and missing paths with warnings", () => {
    const result = mapApplications(
      [
        { name: "Relative", path: "Applications/Relative.app", bundleId: "relative" },
        { name: "Missing", path: "/Applications/Missing.app", bundleId: "missing" },
      ],
      (path) => path === "/Applications/Present.app",
    );
    expect(result.applications).toHaveLength(0);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toContain("invalid path");
    expect(result.warnings[1]).toContain("not available");
  });
});
