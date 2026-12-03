import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { discoverExtensions, parseExtensionManifest } from "../src/discovery/extensions";

const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "command-hub-ext-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function manifest(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    name: "test-extension",
    title: "Test Extension",
    description: "A useful test extension",
    icon: "icon.png",
    author: "acme",
    platforms: ["macOS"],
    categories: ["Productivity", "Developer Tools"],
    commands: [
      { name: "index", title: "Open Test", description: "Open the test view", mode: "view" },
      { name: "run", title: "Run Test", mode: "no-view" },
    ],
    ...overrides,
  });
}

describe("extension manifest parsing", () => {
  it("extracts command metadata and verified icon paths", () => {
    const result = parseExtensionManifest(manifest(), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: (path) => path === "/extensions/test/icon.png",
    });
    expect(result.warnings).toEqual([]);
    expect(result.commands.map((command) => command.id)).toEqual([
      "acme/test-extension/index",
      "acme/test-extension/run",
    ]);
    expect(result.commands[0]).toMatchObject({
      commandTitle: "Open Test",
      extensionTitle: "Test Extension",
      categories: ["Productivity", "Developer Tools"],
      iconPath: "/extensions/test/icon.png",
      manifestPath: "/extensions/test/package.json",
    });
  });

  it("supports owner objects and author objects", () => {
    const result = parseExtensionManifest(manifest({ author: undefined, owner: { name: "raycast" } }), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: () => false,
    });
    expect(result.commands[0]?.ownerOrAuthor).toBe("raycast");
  });

  it("skips Windows-only extensions", () => {
    const result = parseExtensionManifest(manifest({ platforms: ["Windows"] }), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
    });
    expect(result.commands).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("reports invalid manifests and missing metadata", () => {
    expect(parseExtensionManifest("{oops", { directory: "/x", manifestPath: "/x/package.json" }).warnings[0]).toContain(
      "Invalid JSON",
    );
    expect(
      parseExtensionManifest(JSON.stringify({ title: "No name" }), {
        directory: "/x",
        manifestPath: "/x/package.json",
      }).warnings[0],
    ).toContain("no valid name");
    const noAuthor = parseExtensionManifest(manifest({ author: undefined, owner: undefined }), {
      directory: "/x",
      manifestPath: "/x/package.json",
    });
    expect(noAuthor.commands).toEqual([]);
    expect(noAuthor.warnings[0]).toContain("no owner or author");
  });

  it("skips duplicate and malformed command entries", () => {
    const result = parseExtensionManifest(
      manifest({
        commands: [
          { name: "index", title: "First" },
          { name: "index", title: "Duplicate" },
          { name: "Invalid Name", title: "Bad" },
          { name: "missing-title" },
        ],
      }),
      { directory: "/x", manifestPath: "/x/package.json" },
    );
    expect(result.commands.map((command) => command.commandName)).toEqual(["index"]);
    expect(result.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it("ignores icons outside the extension directory", () => {
    const result = parseExtensionManifest(manifest({ icon: "../../outside.png" }), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: () => true,
    });
    expect(result.commands[0]?.iconPath).toBeUndefined();
  });
});

describe("extension discovery", () => {
  it("scans installed manifests and skips broken or excluded extensions", async () => {
    const root = await temporaryDirectory();
    const valid = join(root, "valid");
    const broken = join(root, "broken");
    const windows = join(root, "windows");
    const excluded = join(root, "excluded");
    await Promise.all([mkdir(valid), mkdir(broken), mkdir(windows), mkdir(excluded)]);

    await writeFile(join(valid, "package.json"), manifest());
    await writeFile(join(valid, "icon.png"), "not really a png");
    await writeFile(join(broken, "package.json"), "{broken");
    await writeFile(
      join(windows, "package.json"),
      manifest({ name: "windows-only", title: "Windows Only", author: "acme", platforms: ["Windows"] }),
    );
    await writeFile(
      join(excluded, "package.json"),
      manifest({ name: "excluded-extension", title: "Excluded", author: "acme" }),
    );

    const result = await discoverExtensions(root, { excludeExtensionNames: ["excluded-extension"] });
    expect(result.commands.map((command) => command.id)).toEqual([
      "acme/test-extension/index",
      "acme/test-extension/run",
    ]);
    expect(result.warnings.some((warning) => warning.includes("broken"))).toBe(true);
    expect(result.commands.some((command) => command.extensionName === "windows-only")).toBe(false);
    expect(result.commands.some((command) => command.extensionName === "excluded-extension")).toBe(false);
  });

  it("returns an empty catalog when the root is missing", async () => {
    const result = await discoverExtensions(join(tmpdir(), "command-hub-missing-root"));
    expect(result.commands).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});

describe("extension icon resolution", () => {
  it("resolves manifest icons from the assets subdirectory", () => {
    const result = parseExtensionManifest(manifest({ icon: "assets/icon.png" }), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: (path) => path === "/extensions/test/assets/icon.png",
    });
    expect(result.commands[0]?.iconPath).toBe("/extensions/test/assets/icon.png");
  });

  it("prefers a command-level icon and falls back to the manifest icon", () => {
    const manifestWithCommandIcon = JSON.stringify({
      name: "test-extension",
      title: "Test Extension",
      author: "acme",
      icon: "icon.png",
      commands: [{ name: "index", title: "Open Test", icon: "assets/command-icon.png" }],
    });
    const result = parseExtensionManifest(manifestWithCommandIcon, {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: (path) => path.startsWith("/extensions/test/"),
    });
    expect(result.commands[0]?.iconPath).toBe("/extensions/test/assets/command-icon.png");
    const manifestOnlyResult = parseExtensionManifest(manifest(), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: (path) => path === "/extensions/test/icon.png",
    });
    expect(manifestOnlyResult.commands[0]?.iconPath).toBe("/extensions/test/icon.png");
  });

  it("drops icons that resolve outside the extension directory", () => {
    const result = parseExtensionManifest(manifest({ icon: "../outside.png" }), {
      directory: "/extensions/test",
      manifestPath: "/extensions/test/package.json",
      iconExists: () => true,
    });
    expect(result.commands[0]?.iconPath).toBeUndefined();
  });
});
