import { afterEach, describe, expect, it } from "vitest";
import {
  buildExtensionDeeplink,
  buildScriptCommandDeeplink,
  isRaycastCommandDeeplink,
  isSafeExternalUrl,
  isScriptCommandDeeplink,
  raycastMajorVersion,
  resolveItemTarget,
} from "../src/domain/deeplinks";
import type { HubItem } from "../src/domain/types";
import { makeUrlItem } from "./helpers";

const previousScheme = process.env.RAYCAST_SCHEME;

afterEach(() => {
  if (previousScheme === undefined) delete process.env.RAYCAST_SCHEME;
  else process.env.RAYCAST_SCHEME = previousScheme;
});

describe("deeplinks", () => {
  it("builds extension deeplinks", () => {
    expect(buildExtensionDeeplink("raycast", "github", "my-pull-requests")).toBe(
      "raycast://extensions/raycast/github/my-pull-requests",
    );
    expect(buildExtensionDeeplink("thomas", "visual studio code", "index", "raycast-com")).toBe(
      "raycast-com://extensions/thomas/visual%20studio%20code/index",
    );
  });

  it("builds version-aware script command deeplinks", () => {
    expect(buildScriptCommandDeeplink("zen-personal", { raycastVersion: "1.100.0" })).toBe(
      "raycast://script-commands/zen-personal",
    );
    expect(buildScriptCommandDeeplink("zen-personal", { raycastVersion: "2.15.0" })).toBe(
      "raycast://extensions/raycast/script-commands/zen-personal",
    );
    expect(buildScriptCommandDeeplink("zen-personal")).toBe("raycast://script-commands/zen-personal");
    expect(raycastMajorVersion(undefined)).toBe(1);
    expect(raycastMajorVersion("garbage")).toBe(1);
    expect(raycastMajorVersion("2.0.0")).toBe(2);
  });

  it("uses RAYCAST_SCHEME when present", () => {
    process.env.RAYCAST_SCHEME = "raycast-beta";
    expect(buildScriptCommandDeeplink("hello", { raycastVersion: "2.0.0" })).toBe(
      "raycast-beta://extensions/raycast/script-commands/hello",
    );
  });

  it("classifies Raycast deeplinks", () => {
    expect(isRaycastCommandDeeplink("raycast://extensions/raycast/github/my-pull-requests")).toBe(true);
    expect(isRaycastCommandDeeplink("raycast://extensions/raycast/script-commands/zen")).toBe(false);
    expect(isScriptCommandDeeplink("raycast://extensions/raycast/script-commands/zen")).toBe(true);
    expect(isScriptCommandDeeplink("raycast://script-commands/zen")).toBe(true);
    expect(isScriptCommandDeeplink("raycast://extensions/raycast/github/index")).toBe(false);
    expect(isRaycastCommandDeeplink("https://raycast.com")).toBe(false);
    expect(isRaycastCommandDeeplink("not a url")).toBe(false);
  });

  it("rejects dangerous external URL schemes", () => {
    expect(isSafeExternalUrl("https://example.com")).toBe(true);
    expect(isSafeExternalUrl("mailto:hello@example.com")).toBe(true);
    expect(isSafeExternalUrl("slack://channel?id=1")).toBe(true);
    expect(isSafeExternalUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalUrl("data:text/html,hello")).toBe(false);
    expect(isSafeExternalUrl("not a url")).toBe(false);
  });

  it("resolves launch targets for every item type", () => {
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
    const url = makeUrlItem({ id: "url", target: { url: "https://example.com" } });
    const command: HubItem = {
      ...makeUrlItem({ id: "command" }),
      type: "raycast-command",
      target: {
        ownerOrAuthor: "raycast",
        extensionName: "github",
        commandName: "my-pull-requests",
        deeplink: "raycast://extensions/wrong/wrong/wrong",
      },
    } as HubItem;
    const customCommand: HubItem = {
      ...makeUrlItem({ id: "custom-command" }),
      type: "raycast-command",
      target: { deeplink: "raycast://extensions/acme/tool/run" },
    } as HubItem;
    const script: HubItem = {
      ...makeUrlItem({ id: "script" }),
      type: "script-command",
      target: { path: "/Users/test/scripts/zen.sh", commandSlug: "zen-personal" },
    } as HubItem;
    const customScript: HubItem = {
      ...makeUrlItem({ id: "custom-script" }),
      type: "script-command",
      target: {
        path: "/Users/test/custom/zen.sh",
        commandSlug: "zen-personal",
        deeplink: "raycast://extensions/raycast/script-commands/zen-personal",
      },
    } as HubItem;

    expect(resolveItemTarget(app)).toBe("/Applications/Test.app");
    expect(resolveItemTarget(file)).toBe("/Users/test/notes.md");
    expect(resolveItemTarget(url)).toBe("https://example.com");
    expect(resolveItemTarget(command)).toBe("raycast://extensions/raycast/github/my-pull-requests");
    expect(resolveItemTarget(customCommand)).toBe("raycast://extensions/acme/tool/run");
    expect(resolveItemTarget(script, { raycastVersion: "2.15.0" })).toBe(
      "raycast://extensions/raycast/script-commands/zen-personal",
    );
    expect(resolveItemTarget(script, { raycastVersion: "1.0.0" })).toBe("raycast://script-commands/zen-personal");
    expect(resolveItemTarget(customScript)).toBe("raycast://extensions/raycast/script-commands/zen-personal");
  });

  it("throws when a Raycast command has no launch target", () => {
    const command = {
      ...makeUrlItem({ id: "command" }),
      type: "raycast-command",
      target: {},
    } as HubItem;
    expect(() => resolveItemTarget(command)).toThrow("no launch target");
  });
});
