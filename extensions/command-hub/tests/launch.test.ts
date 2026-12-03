import { beforeAll, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchItem, revealItem, type LaunchApi } from "../src/launch/open-item";
import { makeApplicationItem, makeUrlItem } from "./helpers";
import type { Catalog } from "../src/domain/catalog";

let appPath = "";
const catalog: Catalog = {
  applications: [],
  commands: [],
  scripts: [],
  warnings: [],
  scannedAt: "now",
};
const api = (): LaunchApi => ({
  closeMainWindow: vi.fn(async () => undefined),
  open: vi.fn(async () => undefined),
  showInFinder: vi.fn(async () => undefined),
});

describe("launch adapters", () => {
  beforeAll(async () => {
    appPath = join(await mkdtemp(join(tmpdir(), "command-hub-launch-")), "Test App.app");
    await mkdir(appPath);
    catalog.applications.push({ name: "Test App", path: appPath, bundleId: "com.example.test" });
  });

  it.each([
    ["url", makeUrlItem({ target: { url: "https://example.com" } })],
    ["application", makeApplicationItem({ target: { path: appPath, bundleId: "com.example.test" } })],
  ])("launches a %s through Raycast open", async (_type, item) => {
    const mocked = api();
    await launchItem(item, catalog, mocked);
    expect(mocked.open).toHaveBeenCalledTimes(1);
    expect(mocked.closeMainWindow).toHaveBeenCalledWith({ clearRootSearch: true });
  });

  it("propagates open failures", async () => {
    const mocked = api();
    mocked.open = vi.fn(async () => {
      throw new Error("open failed");
    });
    await expect(launchItem(makeUrlItem(), catalog, mocked)).rejects.toThrow("open failed");
  });

  it("reveals local targets and propagates Finder failures", async () => {
    const mocked = api();
    const item = makeApplicationItem({ target: { path: appPath, bundleId: "com.example.test" } });
    await revealItem(item, catalog, mocked);
    expect(mocked.showInFinder).toHaveBeenCalledWith(item.target.path);
    mocked.showInFinder = vi.fn(async () => {
      throw new Error("finder failed");
    });
    await expect(revealItem(item, catalog, mocked)).rejects.toThrow("finder failed");
  });
});
