import { expect, test } from "vitest";
import { findNewestRelease, SparkleHost } from "./sparkle";

const host: SparkleHost = { installedBuild: "100", systemVersion: "15.2", arch: "x64" };

function appcast(...items: string[]): string {
  return `<?xml version="1.0"?><rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"><channel>${items
    .map((item) => `<item>${item}</item>`)
    .join("")}</channel></rss>`;
}

function release(build: string, extra = ""): string {
  return `<sparkle:version>${build}</sparkle:version><enclosure url="https://example.com/${build}.zip" sparkle:edSignature="sig"/>${extra}`;
}

test("picks the newest release regardless of feed order", () => {
  expect(findNewestRelease(appcast(release("101"), release("110"), release("102")), host)?.build).toBe("110");
});

test("offers nothing when the installed build is current", () => {
  expect(findNewestRelease(appcast(release("100")), host)).toBeUndefined();
});

test("ignores releases this Mac cannot run and beta channels", () => {
  const feed = appcast(
    release("140", "<sparkle:channel>beta</sparkle:channel>"),
    release("130", "<sparkle:minimumSystemVersion>26.0</sparkle:minimumSystemVersion>"),
    release("120", "<sparkle:hardwareRequirements>arm64</sparkle:hardwareRequirements>"),
    release("110"),
  );
  expect(findNewestRelease(feed, host)?.build).toBe("110");
});

test("reads versions from the enclosure in older feeds", () => {
  const feed = appcast(
    `<enclosure url="https://example.com/a.zip" sparkle:version="101" sparkle:shortVersionString="1.10"/>`,
  );
  expect(findNewestRelease(feed, host)).toMatchObject({ build: "101", version: "1.10" });
});

test("leaves major upgrades to the user", () => {
  const feed = appcast(release("200", "<sparkle:minimumAutoupdateVersion>150</sparkle:minimumAutoupdateVersion>"));
  expect(findNewestRelease(feed, host)?.needsUserDecision).toBe(true);
});

test("rejects a page that is not an appcast", () => {
  expect(() => findNewestRelease("<html></html>", host)).toThrow("not a Sparkle appcast");
});
