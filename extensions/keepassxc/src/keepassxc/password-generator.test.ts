import { describe, expect, it, vi } from "vitest";

import { getKeepassxcCliErrorMessage } from "./cli-errors";
import { DEFAULT_GENERATOR_OPTIONS, generatePassword } from "./password-generator";

vi.mock("@raycast/api", () => import("../../test/support/raycast-api"));

describe("generatePassword", () => {
  it("follows the options", async () => {
    const options = { ...DEFAULT_GENERATOR_OPTIONS, length: 20, upper: false, numbers: false };
    expect(await generatePassword(options)).toMatch(/^[a-z]{20}$/);
  });

  it("adds special characters and leaves out the look-alikes", async () => {
    const options = { ...DEFAULT_GENERATOR_OPTIONS, special: true, excludeSimilar: true };
    const password = await generatePassword(options);
    expect(password).toMatch(/[^a-zA-Z0-9]/);
    expect(password).not.toContain("l");
  });

  it("rejects options leaving no character", async () => {
    const options = { ...DEFAULT_GENERATOR_OPTIONS, lower: false, upper: false, exclude: "0123456789" };
    await expect(generatePassword(options).catch(getKeepassxcCliErrorMessage)).resolves.toBe(
      "Invalid generator options",
    );
  });
});
