import { describe, expect, it } from "vitest";
import { Entry } from "./entry";
import {
  hasLegacyWslMetadata,
  PinnedEntries,
  pinnedMapToOrderedEntries,
  sanitizePinnedEntries,
} from "./pinned-entries";

const localEntry: Entry = {
  id: 1,
  type: "local",
  paths: ["/Users/me/project-a"],
  uri: "file:///Users/me/project-a",
  title: "project-a",
  subtitle: "~/project-a",
};

const sshEntry: Entry = {
  id: 2,
  type: "remote",
  paths: ["home/me/remote-app"],
  uri: "ssh://me@example.com/home/me/remote-app",
  title: "remote-app",
  subtitle: "home/me [SSH: example.com]",
};

describe("pinned-entries", () => {
  it("detects legacy WSL metadata only when wsl is truthy", () => {
    const legacyWslPin = {
      ...sshEntry,
      id: 3,
      uri: "ssh://u@Ubuntu/home/u/wsl-app",
      wsl: { user: "u", distro: "Ubuntu" },
    };

    expect(hasLegacyWslMetadata(legacyWslPin)).toBe(true);
    expect(hasLegacyWslMetadata({ ...sshEntry, wsl: null } as unknown as Entry)).toBe(false);
    expect(hasLegacyWslMetadata(localEntry)).toBe(false);
  });

  it("drops legacy WSL pins and re-indexes remaining pinned entries", () => {
    const cachedPins = {
      "ssh://u@Ubuntu/home/u/wsl-app": {
        ...sshEntry,
        id: 3,
        uri: "ssh://u@Ubuntu/home/u/wsl-app",
        order: 0,
        wsl: { user: "u", distro: "Ubuntu" },
      },
      [localEntry.uri]: { ...localEntry, order: 1 },
      [sshEntry.uri]: { ...sshEntry, order: 2 },
    } as unknown as PinnedEntries;

    const sanitized = sanitizePinnedEntries(cachedPins);

    expect(sanitized["ssh://u@Ubuntu/home/u/wsl-app"]).toBeUndefined();
    expect(sanitized[localEntry.uri]?.order).toBe(0);
    expect(sanitized[sshEntry.uri]?.order).toBe(1);
    expect(pinnedMapToOrderedEntries(sanitized).map((entry) => entry.uri)).toEqual([localEntry.uri, sshEntry.uri]);
    expect(pinnedMapToOrderedEntries(cachedPins).map((entry) => entry.id)).toEqual([1, 2]);
  });
});
