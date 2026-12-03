import { describe, expect, it } from "vitest";
import { buildSearchKeywords } from "../src/domain/search";
import type { HubItem } from "../src/domain/types";
import { makeSection, makeUrlItem } from "./helpers";

describe("search keywords", () => {
  const section = makeSection({
    id: "dev",
    title: "Development",
    aliases: ["dev", "coding"],
  });

  it("includes type, description, aliases, keywords and section names", () => {
    const item = makeUrlItem({
      title: "Raycast Docs",
      description: "Developer documentation",
      keywords: ["manual"],
      aliases: ["reference", "docs"],
      sectionId: "dev",
      target: { url: "https://developers.raycast.com" },
    });
    const keywords = buildSearchKeywords(item, section);
    expect(keywords).toEqual(
      expect.arrayContaining([
        "URL",
        "Developer documentation",
        "manual",
        "reference",
        "docs",
        "Development",
        "dev",
        "coding",
        "developers.raycast.com",
      ]),
    );
    expect(new Set(keywords).size).toBe(keywords.length);
  });

  it("adds application bundle identifiers and file names", () => {
    const app: HubItem = {
      ...makeUrlItem({ id: "app" }),
      type: "application",
      target: { path: "/Applications/Test.app", bundleId: "com.example.test" },
    } as HubItem;
    const file: HubItem = {
      ...makeUrlItem({ id: "file" }),
      type: "file",
      target: { path: "/Users/test/notes.md" },
    } as HubItem;
    expect(buildSearchKeywords(app)).toContain("com.example.test");
    expect(buildSearchKeywords(file)).toContain("notes.md");
  });

  it("adds extension and command metadata for Raycast commands", () => {
    const item: HubItem = {
      ...makeUrlItem({ id: "command" }),
      type: "raycast-command",
      target: {
        ownerOrAuthor: "raycast",
        extensionName: "github",
        commandName: "my-pull-requests",
        extensionTitle: "GitHub",
        commandTitle: "My Pull Requests",
      },
    } as HubItem;
    const keywords = buildSearchKeywords(item);
    expect(keywords).toEqual(expect.arrayContaining(["GitHub", "My Pull Requests", "my-pull-requests"]));
    expect(keywords.filter((keyword) => keyword.toLocaleLowerCase() === "github")).toHaveLength(1);
  });
});
