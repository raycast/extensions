import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("swift:../../swift/KeePassXC", () => ({ authenticate: vi.fn(async () => true) }));

const { platform } = process;

// the platform is read when the module loads: it's reloaded on the given one
const loadQuickUnlock = async (value: NodeJS.Platform) => {
  Object.defineProperty(process, "platform", { value });
  vi.resetModules();
  return (await import("./quick-unlock")).quickUnlock;
};

afterEach(() => {
  Object.defineProperty(process, "platform", { value: platform });
});

describe("quickUnlock", () => {
  it("asks Touch ID on macOS", async () => {
    expect(await (await loadQuickUnlock("darwin"))?.()).toBe(true);
  });

  it("is unavailable on Windows", async () => {
    expect(await loadQuickUnlock("win32")).toBeUndefined();
  });
});
