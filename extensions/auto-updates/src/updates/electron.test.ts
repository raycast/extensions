import { expect, test } from "vitest";
import { selectPackage } from "./electron";

const manifestUrl = "https://example.com/releases/latest-mac.yml";
const manifest = {
  version: "2.0.0",
  files: [
    { url: "App-x64.zip", sha512: "x64" },
    { url: "App-arm64.dmg", sha512: "dmg" },
    { url: "App-arm64.zip", sha512: "arm" },
  ],
};

test("picks the archive for this Mac's processor", () => {
  expect(selectPackage(manifest, manifestUrl, "arm64")?.url).toBe("https://example.com/releases/App-arm64.zip");
  expect(selectPackage(manifest, manifestUrl, "x64")?.url).toBe("https://example.com/releases/App-x64.zip");
});

test("never offers an Apple silicon build to an Intel Mac", () => {
  const armOnly = { version: "2.0.0", files: [{ url: "App-arm64.zip", sha512: "arm" }] };
  expect(selectPackage(armOnly, manifestUrl, "x64")).toBeUndefined();
});
