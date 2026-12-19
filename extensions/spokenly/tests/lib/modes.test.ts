import { describe, expect, it, vi } from "vitest";
import { loadModes, parseSavedModes } from "../../src/lib/modes";
import { tryReadJSONPref } from "../../src/lib/plist";

vi.mock("@raycast/utils", () => ({ runAppleScript: vi.fn() }));
vi.mock("../../src/lib/plist", () => ({ tryReadJSONPref: vi.fn() }));

const defaultId = "00000000-0000-4000-8000-000000000001";

describe("Spokenly modes", () => {
  it("reads the sync envelope, recognizes a renamed default, and omits private prompt text", () => {
    const custom = {
      id: "a",
      name: "Product Prompt",
      transcriptionModelID: "parakeetUltra",
      prompt: "Private instructions",
      triggerWords: ["clean this"],
      modeMac: "pasteAndSend",
    };
    const modes = parseSavedModes({
      envelope: {
        items: [
          { value: custom },
          { value: { id: defaultId, name: "My Everyday Mode" } },
          { value: { ...custom, name: "Duplicate" } },
          { value: { id: "b", name: "Disabled", isEnabled: false } },
        ],
      },
    });
    expect(modes.map((mode) => mode.name)).toEqual([
      "My Everyday Mode",
      "Product Prompt",
    ]);
    expect(modes[0].main).toBe(true);
    expect(modes[1]).toMatchObject({
      modelId: "parakeetUltra",
      triggers: ["clean this"],
      usesAI: true,
      sendsAfterPaste: true,
    });
    expect(JSON.stringify(modes)).not.toContain("Private instructions");
  });

  it("reports an unknown format instead of offering an incorrect mode", () => {
    expect(() => parseSavedModes({ envelope: { items: {} } })).toThrow(
      /unrecognized modes format/,
    );
  });

  it("falls back to the legacy main prompt and quick commands", async () => {
    const legacyPreferences: Record<string, unknown> = {
      mainPrompt: {
        id: "legacy-main",
        shortcut: { keys: { keyCode: 15, rawFlags: 1310720 } },
      },
      quickCommands: [{ id: "legacy-quick", name: "Quick fix" }],
    };
    vi.mocked(tryReadJSONPref).mockImplementation(
      (key) => legacyPreferences[key] ?? null,
    );
    const modes = await loadModes();
    expect(modes[0]).toMatchObject({
      main: true,
      legacy: true,
      shortcut: { keyCode: 15, rawFlags: 1310720 },
    });
    expect(modes[1]).toMatchObject({ name: "Quick fix", legacy: true });
  });
});
