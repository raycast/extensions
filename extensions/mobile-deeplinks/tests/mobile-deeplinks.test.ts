import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import {
  parseAdbDevicesOutput,
  parseDevicectlApps,
  parseDevicectlDevices,
  parseSimctlBootedDevices,
} from "../src/device-parsers";
import { generateQrPngToPath } from "../src/qr";
import {
  HISTORY_LIMIT,
  deleteFavoriteFromList,
  removeHistoryItem,
  upsertFavoriteList,
  upsertHistoryList,
} from "../src/storage-logic";
import {
  buildAdbCommand,
  buildSimctlCommand,
  extractScheme,
  isValidDeeplink,
  looksLikeBundleId,
  parseDeeplinkDetails,
  shellQuote,
} from "../src/url";

describe("URL validation and parsing", () => {
  test("validates custom schemes and universal links", () => {
    assert.equal(isValidDeeplink("myapp://home/profile?tab=1"), true);
    assert.equal(isValidDeeplink("exp://192.168.1.10:8081/--/settings"), true);
    assert.equal(
      isValidDeeplink("https://example.com/invite/abc?ref=test"),
      true,
    );
    assert.equal(isValidDeeplink("  demoapp://check-in?mode=fast  "), true);

    assert.equal(isValidDeeplink(""), false);
    assert.equal(isValidDeeplink("not a url"), false);
    assert.equal(isValidDeeplink("myapp://has space"), false);
    assert.equal(isValidDeeplink("://missing-scheme"), false);
    assert.equal(isValidDeeplink("123://invalid-scheme-start"), false);
  });

  test("extracts scheme and deeplink details accurately", () => {
    assert.equal(
      extractScheme("MyApp://settings/account?a=1&b=2#top"),
      "myapp",
    );
    const details = parseDeeplinkDetails(
      "MyApp://settings/account?a=1&b=hello%20world#top",
    );
    assert.equal(details.scheme, "myapp");
    assert.equal(details.hostAndPath, "settings/account");
    assert.equal(details.queryParamCount, 2);
    assert.deepEqual(details.queryParams, [
      { key: "a", value: "1" },
      { key: "b", value: "hello world" },
    ]);
    assert.equal(details.fragment, "top");
  });

  test("validates bundle IDs", () => {
    assert.equal(looksLikeBundleId("com.example.app"), true);
    assert.equal(looksLikeBundleId("org.my-team.app2.dev"), true);
    assert.equal(looksLikeBundleId("singleword"), false);
    assert.equal(looksLikeBundleId("com.example app"), false);
  });
});

describe("POSIX shell quoting and CLI command builders", () => {
  test("single-quotes safely including embedded single quotes and shell metacharacters", () => {
    assert.equal(shellQuote("myapp://open?a=1&b=2"), "'myapp://open?a=1&b=2'");
    assert.equal(
      shellQuote("myapp://note?text=it's$(whoami)"),
      `'myapp://note?text=it'\\''s$(whoami)'`,
    );
  });

  test("builds simctl and adb commands with single-quoted URLs", () => {
    assert.equal(
      buildSimctlCommand("myapp://x?a=1&b=2"),
      "xcrun simctl openurl booted 'myapp://x?a=1&b=2'",
    );
    assert.equal(
      buildSimctlCommand("myapp://x", "UDID-123"),
      "xcrun simctl openurl 'UDID-123' 'myapp://x'",
    );
    assert.equal(
      buildAdbCommand("myapp://x?a=1&b=2"),
      "adb shell am start -a android.intent.action.VIEW -d 'myapp://x?a=1&b=2'",
    );
    assert.equal(
      buildAdbCommand("myapp://x?a=1&b=2", "emulator-5554"),
      "adb -s 'emulator-5554' shell am start -a android.intent.action.VIEW -d 'myapp://x?a=1&b=2'",
    );
  });
});

describe("QR PNG generation", () => {
  test("generates a real PNG file and returns a valid file:// URL with spaces encoded", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "mobile deeplinks qr "));
    try {
      const result = await generateQrPngToPath(
        "myapp://preview?item=42&dark=true",
        tmpDir,
        220,
      );
      assert.equal(result.fileUrl.startsWith("file://"), true);
      assert.equal(result.fileUrl.includes(" "), false);
      const bytes = await readFile(result.filePath);
      // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
      assert.equal(
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
        true,
      );
      assert.equal(bytes.length > 200, true);

      // Second call hits cache and returns identical path
      const cached = await generateQrPngToPath(
        "myapp://preview?item=42&dark=true",
        tmpDir,
        220,
      );
      assert.equal(cached.filePath, result.filePath);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Device JSON and CLI output parsers", () => {
  test("parses simctl booted devices JSON", () => {
    const json = JSON.stringify({
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-18-5": [
          {
            udid: "AAA",
            name: "iPhone 16 Pro",
            state: "Booted",
            isAvailable: true,
          },
          {
            udid: "BBB",
            name: "iPhone SE",
            state: "Shutdown",
            isAvailable: true,
          },
        ],
      },
    });
    assert.deepEqual(parseSimctlBootedDevices(json), [
      { udid: "AAA", name: "iPhone 16 Pro", runtime: "iOS 18.5" },
    ]);
  });

  test("parses adb devices -l output", () => {
    const out = [
      "List of devices attached",
      "emulator-5554          device product:sdk_gphone64_arm64 model:Pixel_8_Pro device:emu64a",
      "R5CT12345              unauthorized",
      "192.168.1.50:5555      device model:Galaxy_S24",
    ].join("\n");
    assert.deepEqual(parseAdbDevicesOutput(out), [
      { serial: "emulator-5554", model: "Pixel 8 Pro", state: "device" },
      { serial: "192.168.1.50:5555", model: "Galaxy S24", state: "device" },
    ]);
  });

  test("parses devicectl devices JSON (modern properties and legacy fields) and excludes simulators", () => {
    const json = JSON.stringify({
      result: {
        devices: [
          {
            identifier: "SIM-1",
            properties: {
              hardware: {
                reality: "simulated",
                platform: "iOS",
                deviceType: "iPhone",
                udid: "SIM-UDID",
              },
              connection: { state: "connected" },
              state: { name: "Sim iPhone" },
            },
          },
          {
            identifier: "CORE-1",
            properties: {
              hardware: {
                reality: "physical",
                platform: "iOS",
                deviceType: "iPhone",
                udid: "00008020-AAA",
                marketingName: "iPhone 16 Pro",
              },
              connection: { state: "connected", transportType: "wired" },
              software: { osVersionNumber: { stringValue: "18.5" } },
              state: { name: "My iPhone" },
            },
          },
          {
            identifier: "CORE-2",
            hardwareProperties: {
              reality: "physical",
              platform: "iOS",
              deviceType: "iPhone",
              udid: "00008020-BBB",
              marketingName: "iPhone XR",
            },
            connectionProperties: { tunnelState: "unavailable" },
            deviceProperties: { name: "Offline Phone" },
          },
        ],
      },
    });
    assert.deepEqual(parseDevicectlDevices(json), [
      {
        identifier: "CORE-1",
        udid: "00008020-AAA",
        name: "My iPhone",
        model: "iPhone 16 Pro",
        osVersion: "18.5",
        connectionState: "connected",
        transportType: "wired",
      },
    ]);
  });

  test("parses devicectl installed apps JSON and sorts developer apps first", () => {
    const json = JSON.stringify({
      result: {
        apps: [
          {
            bundleIdentifier: "com.apple.mobilesafari",
            name: "Safari",
            version: "18.5",
            builtByDeveloper: false,
            defaultApp: true,
            removable: false,
            hidden: false,
          },
          {
            bundleIdentifier: "com.hidden.daemon",
            name: "Hidden",
            builtByDeveloper: false,
            hidden: true,
          },
          {
            bundleIdentifier: "com.example.devapp",
            name: "My Dev App",
            version: "1.2.0",
            builtByDeveloper: true,
            defaultApp: false,
            removable: true,
            hidden: false,
          },
        ],
      },
    });
    const apps = parseDevicectlApps(json);
    assert.deepEqual(
      apps.map((a) => a.bundleIdentifier),
      ["com.example.devapp", "com.apple.mobilesafari"],
    );
    assert.equal(apps[0].builtByDeveloper, true);
  });
});

describe("History and favorites storage logic", () => {
  test("deduplicates history, keeps newest first, and caps at 30 items", () => {
    let list = upsertHistoryList([], "myapp://a", "iOS Simulator", 100);
    list = upsertHistoryList(list, "myapp://b", "Android", 200);
    list = upsertHistoryList(list, "myapp://a", "iPhone", 300);
    assert.deepEqual(
      list.map((i) => i.url),
      ["myapp://a", "myapp://b"],
    );
    assert.equal(list[0].lastTarget, "iPhone");

    for (let i = 0; i < 40; i++) {
      list = upsertHistoryList(
        list,
        `myapp://item-${i}`,
        "iOS Simulator",
        1000 + i,
      );
    }
    assert.equal(list.length, HISTORY_LIMIT);
    assert.equal(list[0].url, "myapp://item-39");

    list = removeHistoryItem(list, "myapp://item-39");
    assert.equal(list.length, HISTORY_LIMIT - 1);
  });

  test("creates, updates, and deletes favorites cleanly", () => {
    let favs = upsertFavoriteList(
      [],
      { label: "Home", url: "myapp://home" },
      100,
    );
    assert.equal(favs.length, 1);
    const id = favs[0].id;
    favs = upsertFavoriteList(
      favs,
      { id, label: "Home V2", url: "myapp://home/v2" },
      200,
    );
    assert.equal(favs.length, 1);
    assert.equal(favs[0].label, "Home V2");
    assert.equal(favs[0].url, "myapp://home/v2");
    favs = deleteFavoriteFromList(favs, id);
    assert.equal(favs.length, 0);
  });
});
