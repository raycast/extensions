import { execFileSync } from "child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseDefaults, readDefaults } from "../../src/lib/defaults";
import { declaresDeepLinks, rowUrl, supportsDeepLinks } from "../../src/lib/deeplinks";
import { findApp, isRunning, requireApp, SetupError } from "../../src/lib/setup";

const FIXTURE = join(__dirname, "..", "fixtures", "defaults.xml");

describe("rowUrl", () => {
  it("builds a run link", () => {
    expect(rowUrl("action.keepAwake.60")).toBe("vorssaint://run/action.keepAwake.60");
  });
});

describe("declaresDeepLinks", () => {
  it("finds the scheme among several URL types, whatever its case", () => {
    expect(
      declaresDeepLinks([
        { CFBundleURLSchemes: ["vorssaint-new-file"] },
        { CFBundleURLSchemes: ["Vorssaint"] },
      ]),
    ).toBe(true);
  });

  it("does not mistake the Finder extension scheme for it", () => {
    expect(declaresDeepLinks([{ CFBundleURLSchemes: ["vorssaint-new-file"] }])).toBe(false);
  });

  it.each([undefined, null, "vorssaint", {}, [null], [{}], [{ CFBundleURLSchemes: "vorssaint" }]])(
    "is false for %j",
    (value) => {
      expect(declaresDeepLinks(value)).toBe(false);
    },
  );
});

describe("parseDefaults", () => {
  it("rejects a plist that is not a dictionary", () => {
    expect(() =>
      parseDefaults('<?xml version="1.0"?><plist version="1.0"><array/></plist>'),
    ).toThrow("not a dictionary");
  });
});

describe.runIf(process.platform === "darwin")("with the real macOS tools", () => {
  let root: string;

  function makeApp(name: string, infoPlistXml: string): string {
    const app = join(root, `${name}.app`);
    mkdirSync(join(app, "Contents"), { recursive: true });
    const info = join(app, "Contents", "Info.plist");
    writeFileSync(info, infoPlistXml);
    execFileSync("/usr/bin/plutil", ["-convert", "binary1", info]);
    return app;
  }

  const info = (body: string) =>
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>com.example.app</string>${body}</dict></plist>`;
  const urlTypes = (scheme: string) =>
    `<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLSchemes</key><array><string>${scheme}</string></array></dict></array>`;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "vorssaint-native-")));
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("reads a binary preferences file, nested values and data included", async () => {
    const file = join(root, "prefs.plist");
    copyFileSync(FIXTURE, file);
    execFileSync("/usr/bin/plutil", ["-convert", "binary1", file]);

    const defaults = await readDefaults(file);
    expect(defaults["featureAvailable.keepAwake"]).toBe(true);
    expect(defaults["featureAvailable.commandBar"]).toBe(false);
    expect(defaults.notchSize).toBe("spacious");
    expect(defaults.onboardingStep).toBe(3);
    expect(defaults.keepAwakeSessionEnd).toEqual({ end: 820000000, minutes: 60 });
    expect(defaults.switcherPreviewExcludedApps).toEqual([]);
    expect(Buffer.from(defaults.exampleBlob as Uint8Array).toString()).toBe("hello");
  });

  it("reads a domain that does not exist as empty", async () => {
    expect(await readDefaults("com.example.vorssaint-raycast-tests.absent")).toEqual({});
  });

  it("detects an app that registers the link scheme", async () => {
    expect(await supportsDeepLinks(makeApp("Links", info(urlTypes("vorssaint"))))).toBe(true);
  });

  it("does not count the Finder extension scheme", async () => {
    const app = makeApp("FinderOnly", info(urlTypes("vorssaint-new-file")));
    expect(await supportsDeepLinks(app)).toBe(false);
  });

  it("reads an app with no URL types as not supporting links", async () => {
    expect(await supportsDeepLinks(makeApp("Plain", info("")))).toBe(false);
  });

  it("fails on an Info.plist it cannot read instead of answering no", async () => {
    const app = join(root, "Broken.app");
    mkdirSync(join(app, "Contents"), { recursive: true });
    writeFileSync(
      join(app, "Contents", "Info.plist"),
      Buffer.concat([Buffer.from("bplist00"), Buffer.from([0xff, 0x00, 0x13, 0x37, 0xfe])]),
    );
    await expect(supportsDeepLinks(app)).rejects.toThrow();
    await expect(supportsDeepLinks(join(root, "Missing.app"))).rejects.toThrow();
  });

  it("finds the first app path that exists", () => {
    const app = makeApp("Found", info(""));
    expect(findApp([join(root, "Nope.app"), app])).toBe(app);
    expect(findApp([join(root, "Nope.app")])).toBeUndefined();
    expect(() => requireApp([join(root, "Nope.app")])).toThrow(SetupError);
  });

  it("reports a process that is not running", async () => {
    expect(await isRunning("vorssaint-raycast-no-such-process")).toBe(false);
  });
});
