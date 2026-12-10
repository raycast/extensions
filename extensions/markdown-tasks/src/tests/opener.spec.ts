import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { findObsidianVault, openTarget, parseOpenWith } from "../api/opener";
import { expandHome, getMarkdownFilePaths, resolveTaskRoot } from "../api/taskRoot";

vi.mock("@raycast/api");

let dir: string;
beforeEach(async () => {
  dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "md-tasks-")));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe("openTarget", () => {
  it("builds the same Advanced URI as the Obsidian extension, from a subfolder of the vault", async () => {
    const vault = path.join(dir, "My Vault");
    await fs.mkdir(path.join(vault, ".obsidian"), { recursive: true });
    const file = path.join(vault, "Projects", "Ship it.md");
    expect(findObsidianVault(file)).toEqual({ name: "My Vault", path: vault });
    expect(openTarget("obsidianAdvancedUri", file, 12)).toBe(
      "obsidian://advanced-uri?vault=My%20Vault&filepath=Projects%2FShip%20it.md&line=12"
    );
    expect(openTarget("obsidian", file, 12)).toBe("obsidian://open?vault=My%20Vault&file=Projects%2FShip%20it.md");
  });

  it("falls back to the file itself outside a vault", () => {
    const file = path.join(dir, "Notes", "Inbox.md");
    expect(openTarget("obsidian", file, 3)).toBe(file);
    expect(openTarget("default", file, 3)).toBe(file);
  });

  it("percent-encodes iCloud paths for editors", () => {
    const file = "/Users/me/Library/Mobile Documents/com~apple~CloudDocs/Tasks/Inbox.md";
    expect(openTarget("vscode", file, 4)).toBe(
      "vscode://file/Users/me/Library/Mobile%20Documents/com~apple~CloudDocs/Tasks/Inbox.md:4:1"
    );
    expect(openTarget("cursor", file)).toBe(
      "cursor://file/Users/me/Library/Mobile%20Documents/com~apple~CloudDocs/Tasks/Inbox.md"
    );
  });

  it("treats unknown preference values as the default app", () => {
    expect(parseOpenWith("nope")).toBe("default");
    expect(parseOpenWith(undefined)).toBe("default");
    expect(parseOpenWith("zed")).toBe("zed");
  });
});

describe("tasks folder", () => {
  it("expands ~ and rejects missing folders", async () => {
    expect(expandHome("~/Tasks")).toBe(path.join(os.homedir(), "Tasks"));
    await expect(resolveTaskRoot("")).rejects.toThrow(/No tasks folder/);
    await expect(resolveTaskRoot(path.join(dir, "missing"))).rejects.toThrow(/not found/);
    expect(await resolveTaskRoot(dir)).toEqual({ name: path.basename(dir), path: dir });
  });

  it("scans Markdown files, skipping excluded, hidden and Obsidian-ignored folders", async () => {
    const write = async (rel: string) => {
      await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
      await fs.writeFile(path.join(dir, rel), "- [ ] x\n");
    };
    await Promise.all(
      ["Inbox.md", "Projects/A.md", "Archive/Old.md", "Ignored/B.md", ".trash/C.md", "notes.txt"].map(write)
    );
    await fs.mkdir(path.join(dir, ".obsidian"));
    await fs.writeFile(path.join(dir, ".obsidian", "app.json"), JSON.stringify({ userIgnoreFilters: ["Ignored"] }));
    const files = (await getMarkdownFilePaths(dir, ["Archive"])).map((f) => path.relative(dir, f)).sort();
    expect(files).toEqual(["Inbox.md", path.join("Projects", "A.md")]);
  });
});
