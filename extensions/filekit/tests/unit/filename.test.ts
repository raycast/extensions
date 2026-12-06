import { describe, expect, it } from "vitest";
import { sanitizeForFileName, validateFileName } from "../../src/lib/validation/filename";
import { candidateName, extensionOf, splitName } from "../../src/lib/filesystem/names";

describe("validateFileName", () => {
  it.each(["", "   ", ".", "..", "a/b", "a:b", "a\0b", "tab\there", "x".repeat(256)])("rejects %j", (name) => {
    expect(validateFileName(name).ok).toBe(false);
  });

  it.each([
    ".env",
    "Makefile",
    "notes.md",
    "my file (1).txt",
    "日本語.txt",
    "a; rm -rf x",
    "$(whoami).sh",
    "émoji 🎉.md",
  ])("accepts %j", (name) => {
    expect(validateFileName(name)).toEqual({ ok: true, name: name.normalize("NFC") });
  });

  it("trims and normalises to NFC", () => {
    const nfd = "Café.txt";
    expect(validateFileName(`  ${nfd} `)).toEqual({ ok: true, name: "Café.txt" });
  });

  it("counts bytes, not characters", () => {
    expect(validateFileName("é".repeat(127)).ok).toBe(true); // 254 bytes
    expect(validateFileName("é".repeat(128)).ok).toBe(false); // 256 bytes
  });
});

describe("names", () => {
  it("splits dotfiles and extensionless names without an extension", () => {
    expect(splitName(".env")).toEqual({ base: ".env", ext: "" });
    expect(splitName("Makefile")).toEqual({ base: "Makefile", ext: "" });
    expect(splitName("a.tar.gz")).toEqual({ base: "a.tar", ext: ".gz" });
    expect(splitName("trailing.")).toEqual({ base: "trailing.", ext: "" });
  });

  it("builds Finder-style candidates", () => {
    expect(candidateName("untitled.txt", 1)).toBe("untitled.txt");
    expect(candidateName("untitled.txt", 2)).toBe("untitled 2.txt");
    expect(candidateName(".env", 3)).toBe(".env 3");
    expect(candidateName("my.folder", 2, true)).toBe("my.folder 2");
  });

  it("lower-cases extensions", () => {
    expect(extensionOf("A.JSON")).toBe("json");
    expect(extensionOf(".gitignore")).toBe("");
  });

  it("sanitises text into a filename", () => {
    expect(sanitizeForFileName("  My / Title: draft?  ")).toBe("My Title draft");
    expect(sanitizeForFileName("...hidden")).toBe("hidden");
    expect(sanitizeForFileName("///")).toBeUndefined();
  });
});
