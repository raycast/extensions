import { promisify } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockExecFile, mockRunAppleScript } = vi.hoisted(() => ({
  mockExecFile: vi.fn(),
  mockRunAppleScript: vi.fn(),
}));

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const { promisify: nodePromisify } = await import("node:util");
  const wrappedExecFile = Object.assign(mockExecFile, {
    [nodePromisify.custom]: (
      file: string,
      args: readonly string[],
      options: unknown,
    ): Promise<{ stdout: string; stderr: string }> =>
      new Promise((resolve, reject) => {
        mockExecFile(file, args, options, (err: Error | null, stdout = "", stderr = "") => {
          if (err) {
            reject(err);
          } else {
            resolve({ stdout, stderr });
          }
        });
      }),
  });
  return {
    ...actual,
    execFile: wrappedExecFile,
  };
});

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  },
}));

vi.mock("@raycast/utils", () => ({
  runAppleScript: mockRunAppleScript,
}));

import {
  assertValidInterface,
  assertValidSsid,
  buildForgetNetworkAppleScript,
  buildWifiSections,
  connectToNetwork,
  disconnectCurrentNetwork,
  escapeAppleScriptString,
  forgetKnownNetwork,
  formatSignalLabel,
  getNetworkRowActionSpec,
  getWifiInterface,
  getWifiPower,
  getWifiSnapshot,
  invalidateInFlightScan,
  isScanInFlight,
  listKnownNetworks,
  mapCoreWlanSecurity,
  mergeCachedStageSnapshot,
  NETWORKSETUP_BIN,
  OSASCRIPT_BIN,
  parseAirportPower,
  parseCoreWlanScanOutput,
  parseHardwarePorts,
  parsePreferredNetworks,
  scanCoreWlan,
  type WifiState,
  setWifiPower,
} from "./wifi";
import { getNetworkDisplayInfo } from "./aliases";

const REAL_CAPTURED_HARDWARE_PORTS = `
Hardware Port: Ethernet Adapter (en4)
Device: en4
Ethernet Address: 02:00:00:00:00:04

Hardware Port: Thunderbolt Bridge
Device: bridge0
Ethernet Address: 02:00:00:00:00:00

Hardware Port: Wi-Fi
Device: en0
Ethernet Address: 02:00:00:00:00:01

Hardware Port: Thunderbolt 1
Device: en1
Ethernet Address: 02:00:00:00:00:02

VLAN Configurations
===================
`;

const REAL_CAPTURED_PREFERRED_NETWORKS = [
  "Preferred networks on en0:",
  "\tHome-Fiber-5G",
  "\tCoffee-Shop-Guest",
  "\tPhone Hotspot 5G",
  "\t  Leading-Space-SSID",
].join("\n");

const HOSTILE_SSIDS = [
  'evil"double"quotes',
  "evil'single'quotes",
  "back\\slash\\path",
  "cmd$(whoami)`id`",
  "semi;colon;rm -rf /",
  "line1\nline2",
  "cr\rreturn",
  "emoji-wifi-📡🔥",
  "12345678901234567890123456789012",
  "café-🚀-net-2026-test-ssid-32b",
];

describe("parseHardwarePorts", () => {
  it("extracts the Wi-Fi device name from networksetup -listallhardwareports output", () => {
    expect(parseHardwarePorts(REAL_CAPTURED_HARDWARE_PORTS)).toBe("en0");
  });

  it("supports legacy AirPort hardware port label", () => {
    const legacy = `
Hardware Port: AirPort
Device: en1
Ethernet Address: 02:00:00:00:00:99
`;
    expect(parseHardwarePorts(legacy)).toBe("en1");
  });

  it("returns null when no Wi-Fi hardware port exists", () => {
    expect(parseHardwarePorts("Hardware Port: Thunderbolt 1\nDevice: en1\n")).toBeNull();
  });
});

describe("parseAirportPower", () => {
  it("parses On and Off power states", () => {
    expect(parseAirportPower("Wi-Fi Power (en0): On\n")).toBe(true);
    expect(parseAirportPower("Wi-Fi Power (en0): Off\n")).toBe(false);
  });

  it("throws on malformed output", () => {
    expect(() => parseAirportPower("unexpected output")).toThrow(/Unexpected airport power output/);
  });
});

describe("parsePreferredNetworks", () => {
  it("parses tab-indented preferred networks and preserves internal whitespace", () => {
    expect(parsePreferredNetworks(REAL_CAPTURED_PREFERRED_NETWORKS)).toEqual([
      "Home-Fiber-5G",
      "Coffee-Shop-Guest",
      "Phone Hotspot 5G",
      "  Leading-Space-SSID",
    ]);
  });

  it("returns empty array when no preferred networks are saved", () => {
    expect(parsePreferredNetworks("There are no preferred wireless networks on en0.\n")).toEqual([]);
  });

  it("handles hostile SSIDs and whitespace-only SSIDs in preferred list", () => {
    const output = ["Preferred networks on en0:", "\t" + HOSTILE_SSIDS[0], "\t   ", "", "\t" + HOSTILE_SSIDS[3]].join(
      "\n",
    );
    expect(parsePreferredNetworks(output)).toEqual([HOSTILE_SSIDS[0], "   ", HOSTILE_SSIDS[3]]);
  });
});

describe("mapCoreWlanSecurity", () => {
  it("maps CoreWLAN security codes by specificity", () => {
    expect(mapCoreWlanSecurity([0])).toEqual({ security: "Open", isSecured: false });
    expect(mapCoreWlanSecurity([14])).toEqual({ security: "OWE", isSecured: false });
    expect(mapCoreWlanSecurity([3, 4, 11, 13])).toEqual({ security: "WPA2/WPA3 Personal", isSecured: true });
    expect(mapCoreWlanSecurity([4, 11])).toEqual({ security: "WPA3 Personal", isSecured: true });
    expect(mapCoreWlanSecurity([3, 4])).toEqual({ security: "WPA2 Personal", isSecured: true });
    expect(mapCoreWlanSecurity([9])).toEqual({ security: "WPA2 Enterprise", isSecured: true });
    expect(mapCoreWlanSecurity([12])).toEqual({ security: "WPA3 Enterprise", isSecured: true });
    expect(mapCoreWlanSecurity([])).toEqual({ security: "Secured", isSecured: true });
  });
});

describe("parseCoreWlanScanOutput", () => {
  it("deduplicates multi-BSSID entries per SSID keeping the active channel or strongest RSSI", () => {
    const payload = JSON.stringify({
      interfaceName: "en0",
      powerOn: true,
      isAssociated: true,
      currentSsid: "Home-Fiber-5G",
      currentRssi: -48,
      currentNoise: -94,
      currentChannel: 64,
      currentSecurityCode: 4,
      knownSsids: ["Home-Fiber-5G", "Home-Fiber-5G", "Phone Hotspot"],
      networks: [
        { ssid: "Home-Fiber-5G", rssi: -45, noise: -94, channel: 11, securityCodes: [4] },
        { ssid: "Home-Fiber-5G", rssi: -48, noise: -94, channel: 64, securityCodes: [4, 13] },
        { ssid: "Guest-Open", rssi: -61, noise: -92, channel: 11, securityCodes: [0] },
        { ssid: "Neighbor-5G", rssi: -75, noise: -90, channel: 149, securityCodes: [11] },
      ],
    });

    const parsed = parseCoreWlanScanOutput(payload);
    expect(parsed.powerOn).toBe(true);
    expect(parsed.isAssociated).toBe(true);
    expect(parsed.currentSsid).toBe("Home-Fiber-5G");
    expect(parsed.currentChannel).toBe(64);
    expect(parsed.currentSecurityCode).toBe(4);
    expect(parsed.knownSsids).toEqual(["Home-Fiber-5G", "Phone Hotspot"]);
    expect(parsed.isRedacted).toBe(false);
    expect(parsed.networks).toEqual([
      {
        ssid: "Home-Fiber-5G",
        rssi: -48,
        noise: -94,
        channel: 64,
        security: "WPA2/WPA3 Personal",
        isSecured: true,
        securityCodes: [4, 13],
      },
      {
        ssid: "Guest-Open",
        rssi: -61,
        noise: -92,
        channel: 11,
        security: "Open",
        isSecured: false,
        securityCodes: [0],
      },
      {
        ssid: "Neighbor-5G",
        rssi: -75,
        noise: -90,
        channel: 149,
        security: "WPA3 Personal",
        isSecured: true,
        securityCodes: [11],
      },
    ]);
  });

  it("picks the same connected BSSID regardless of CoreWLAN scan entry order", () => {
    const entryCh11 = { ssid: "Home-Fiber-5G", rssi: -52, noise: -94, channel: 11, securityCodes: [4] };
    const entryCh36 = { ssid: "Home-Fiber-5G", rssi: -45, noise: -94, channel: 36, securityCodes: [4] };
    const makePayload = (networks: (typeof entryCh11)[]) =>
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: "Home-Fiber-5G",
        currentRssi: -50,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        knownSsids: ["Home-Fiber-5G"],
        networks,
      });

    const firstOrder = parseCoreWlanScanOutput(makePayload([entryCh11, entryCh36]));
    const reversedOrder = parseCoreWlanScanOutput(makePayload([entryCh36, entryCh11]));

    expect(firstOrder.networks).toEqual(reversedOrder.networks);
    expect(firstOrder.networks[0]?.channel).toBe(11);
  });

  it("keeps isRedacted false when currentSsid is null under osascript but scanned SSIDs are visible", () => {
    const payload = JSON.stringify({
      interfaceName: "en0",
      powerOn: true,
      isAssociated: true,
      currentSsid: null,
      currentRssi: -52,
      currentNoise: -94,
      currentChannel: 11,
      currentSecurityCode: 4,
      networks: [{ ssid: "Home-Fiber-5G", rssi: -52, noise: -94, channel: 11, securityCodes: [4] }],
    });

    const parsed = parseCoreWlanScanOutput(payload);
    expect(parsed.isAssociated).toBe(true);
    expect(parsed.currentSsid).toBeNull();
    expect(parsed.isRedacted).toBe(false);
    expect(parsed.networks).toHaveLength(1);
  });

  it("picks the strongest BSSID for unrelated networks even when a weaker BSSID shares the active channel", () => {
    const payload = JSON.stringify({
      interfaceName: "en0",
      powerOn: true,
      isAssociated: true,
      currentSsid: "Network-A",
      currentRssi: -55,
      currentNoise: -94,
      currentChannel: 11,
      currentSecurityCode: 4,
      networks: [
        { ssid: "Network-A", rssi: -55, noise: -94, channel: 11, securityCodes: [4] },
        { ssid: "Network-B", rssi: -56, noise: -94, channel: 11, securityCodes: [4] },
        { ssid: "Network-B", rssi: -40, noise: -94, channel: 36, securityCodes: [4] },
      ],
    });

    const parsed = parseCoreWlanScanOutput(payload);
    const networkB = parsed.networks.find((n) => n.ssid === "Network-B");
    expect(networkB?.rssi).toBe(-40);
    expect(networkB?.channel).toBe(36);
  });

  it("flags isRedacted only when scanned SSIDs themselves are redacted", () => {
    const payload = JSON.stringify({
      interfaceName: "en0",
      powerOn: true,
      isAssociated: true,
      currentSsid: null,
      currentRssi: -52,
      currentNoise: -94,
      networks: [{ ssid: "<redacted>", rssi: -55, noise: -92, channel: 36, securityCodes: [4] }],
    });

    const parsed = parseCoreWlanScanOutput(payload);
    expect(parsed.isRedacted).toBe(true);
    expect(parsed.networks).toEqual([]);
  });

  it("preserves hostile SSIDs in scan output without crashing", () => {
    const payload = JSON.stringify({
      interfaceName: "en0",
      powerOn: true,
      isAssociated: false,
      currentSsid: null,
      networks: HOSTILE_SSIDS.map((ssid, index) => ({
        ssid,
        rssi: -40 - index,
        noise: -95,
        channel: 36,
        securityCodes: [4],
      })),
    });

    const parsed = parseCoreWlanScanOutput(payload);
    expect(parsed.networks.map((n) => n.ssid)).toEqual(HOSTILE_SSIDS);
  });

  it("throws on invalid JSON", () => {
    expect(() => parseCoreWlanScanOutput("{not-json")).toThrow(/Failed to parse CoreWLAN scan output/);
  });
});

describe("connected-state matching and three-section grouping (buildWifiSections)", () => {
  it("groups into Available Known (connected first then signal), Available (signal), and Known out-of-range (alphabetical)", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: "Home-Fiber-5G",
        currentRssi: -50,
        currentNoise: -94,
        currentChannel: 64,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Home-Fiber-5G", rssi: -50, noise: -94, channel: 64, securityCodes: [4] },
          { ssid: "Office-Net", rssi: -70, noise: -92, channel: 11, securityCodes: [9] },
          { ssid: "Phone Hotspot", rssi: -55, noise: -92, channel: 36, securityCodes: [11] },
          { ssid: "Cafe-Free", rssi: -80, noise: -90, channel: 1, securityCodes: [0] },
          { ssid: "Neighbor-Mesh", rssi: -45, noise: -93, channel: 149, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Zeta-Hotel", "Alpha-Work", "Office-Net", "Home-Fiber-5G", "Phone Hotspot"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBe("Home-Fiber-5G");
    expect(sections.hasHiddenConnectedNetwork).toBe(false);
    expect(sections.availableKnownNetworks).toEqual([
      {
        ssid: "Home-Fiber-5G",
        status: "connected",
        rssi: -50,
        security: "WPA2 Personal",
        isSecured: true,
        isInferredConnection: false,
        isSaved: true,
      },
      {
        ssid: "Phone Hotspot",
        status: "in-range",
        rssi: -55,
        security: "WPA3 Personal",
        isSecured: true,
      },
      {
        ssid: "Office-Net",
        status: "in-range",
        rssi: -70,
        security: "WPA2 Enterprise",
        isSecured: true,
      },
    ]);

    expect(sections.availableNetworks.map((n) => n.ssid)).toEqual(["Neighbor-Mesh", "Cafe-Free"]);
    expect(sections.outOfRangeKnownNetworks.map((n) => n.ssid)).toEqual(["Alpha-Work", "Zeta-Hotel"]);
  });

  it("promotes a single unambiguous saved match and supports WPA2/WPA3 transition compatibility", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -69,
        currentNoise: -97,
        currentChannel: 60,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Campus_Learner", rssi: -69, noise: -97, channel: 60, securityCodes: [13] },
          { ssid: "Campus_Faculty", rssi: -70, noise: -97, channel: 60, securityCodes: [9, 12] },
          { ssid: "Campus_Guest", rssi: -70, noise: -97, channel: 60, securityCodes: [14] },
          { ssid: "Phone Hotspot", rssi: -81, noise: -92, channel: 149, securityCodes: [13] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Campus_Learner"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBe("Campus_Learner");
    expect(sections.hasHiddenConnectedNetwork).toBe(false);
    expect(sections.availableKnownNetworks.map((n) => [n.ssid, n.status, n.isInferredConnection])).toEqual([
      ["Campus_Learner", "connected", true],
    ]);
  });

  it("promotes the sole matching saved network even when an unsaved AP shares channel, security, and ±6 dBm RSSI", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Saved-Office", rssi: -54, noise: -94, channel: 11, securityCodes: [13] },
          { ssid: "Unsaved-Guest", rssi: -56, noise: -94, channel: 11, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Saved-Office"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBe("Saved-Office");
    expect(sections.hasHiddenConnectedNetwork).toBe(false);
    expect(sections.availableKnownNetworks.map((n) => n.status)).toEqual(["connected"]);
  });

  it("falls back to generic Connected Network when Mesh-A has a stronger AP on channel 36 and an active-channel AP on 11 alongside Mesh-B", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Mesh-A", rssi: -45, noise: -94, channel: 36, securityCodes: [4] },
          { ssid: "Mesh-A", rssi: -54, noise: -94, channel: 11, securityCodes: [4] },
          { ssid: "Mesh-B", rssi: -56, noise: -94, channel: 11, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Mesh-A", "Mesh-B"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBeNull();
    expect(sections.hasHiddenConnectedNetwork).toBe(true);
    expect(sections.availableKnownNetworks.every((n) => n.status === "in-range")).toBe(true);
  });

  it("promotes a saved network to connected only when currentSsid provides authoritative identity", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: "Home-Main",
        currentRssi: -50,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Home-Main", rssi: -52, noise: -94, channel: 11, securityCodes: [4] },
          { ssid: "Home-Far-Extender", rssi: -71, noise: -94, channel: 11, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Home-Main", "Home-Far-Extender"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBe("Home-Main");
    expect(sections.hasHiddenConnectedNetwork).toBe(false);
    expect(sections.availableKnownNetworks.map((n) => [n.ssid, n.status])).toEqual([
      ["Home-Main", "connected"],
      ["Home-Far-Extender", "in-range"],
    ]);
  });

  it("falls back to generic Connected Network row when multiple saved networks match channel, security, and ±6 dBm RSSI", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Home-24G", rssi: -54, noise: -94, channel: 11, securityCodes: [4] },
          { ssid: "Home-Guest", rssi: -57, noise: -94, channel: 11, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Home-24G", "Home-Guest"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBeNull();
    expect(sections.hasHiddenConnectedNetwork).toBe(true);
    expect(sections.availableKnownNetworks.every((n) => n.status === "in-range")).toBe(true);
  });

  it("falls back to generic Connected Network row when no saved network passes channel + security + ±6 dBm RSSI", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -48,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [
          // Same channel and security, but RSSI differs by 10 dBm (> ±6 dBm)
          { ssid: "Saved-Far", rssi: -58, noise: -94, channel: 11, securityCodes: [4] },
          // Different security
          { ssid: "Saved-Open", rssi: -48, noise: -94, channel: 11, securityCodes: [0] },
          // Different channel
          { ssid: "Saved-5G", rssi: -48, noise: -94, channel: 64, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Saved-Far", "Saved-Open", "Saved-5G"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBeNull();
    expect(sections.hasHiddenConnectedNetwork).toBe(true);
    expect(sections.availableKnownNetworks.every((n) => n.status === "in-range")).toBe(true);
  });

  it("ignores unnamed APs when a single saved network unambiguously matches active channel, security, and ±6 dBm RSSI", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [
          { ssid: "Saved-Office", rssi: -54, noise: -94, channel: 11, securityCodes: [4] },
          { ssid: null, rssi: -56, noise: -94, channel: 11, securityCodes: [4] },
        ],
      }),
    );

    const sections = buildWifiSections({
      knownSsids: ["Saved-Office"],
      scan,
    });

    expect(sections.resolvedCurrentSsid).toBe("Saved-Office");
    expect(sections.hasHiddenConnectedNetwork).toBe(false);
    expect(sections.availableKnownNetworks.map((n) => n.status)).toEqual(["connected"]);
  });

  it("falls back to generic Connected Network when linkChangedDuringScan is true or security/RSSI is missing", () => {
    const linkChangedScan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        linkChangedDuringScan: true,
        networks: [{ ssid: "Saved-Office", rssi: -55, noise: -94, channel: 11, securityCodes: [4] }],
      }),
    );
    expect(buildWifiSections({ knownSsids: ["Saved-Office"], scan: linkChangedScan }).resolvedCurrentSsid).toBeNull();

    const missingRssiScan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: null,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        networks: [{ ssid: "Saved-Office", rssi: -55, noise: -94, channel: 11, securityCodes: [4] }],
      }),
    );
    expect(buildWifiSections({ knownSsids: ["Saved-Office"], scan: missingRssiScan }).resolvedCurrentSsid).toBeNull();

    const missingSecScan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: null,
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: null,
        networks: [{ ssid: "Saved-Office", rssi: -55, noise: -94, channel: 11, securityCodes: [4] }],
      }),
    );
    expect(buildWifiSections({ knownSsids: ["Saved-Office"], scan: missingSecScan }).resolvedCurrentSsid).toBeNull();
  });

  it("marks an authoritative connected network absent from knownSsids with isSaved: false", () => {
    const scan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: "Ephemeral-Net",
        currentRssi: -55,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 0,
        networks: [{ ssid: "Ephemeral-Net", rssi: -55, noise: -94, channel: 11, securityCodes: [0] }],
      }),
    );

    const sections = buildWifiSections({ knownSsids: [], scan });
    expect(sections.resolvedCurrentSsid).toBe("Ephemeral-Net");
    expect(sections.availableKnownNetworks[0]?.isSaved).toBe(false);
  });
});

describe("actions per row state (getNetworkRowActionSpec)", () => {
  it("returns Disconnect first then Nickname, Reset, and Forget for a matched connected network", () => {
    expect(getNetworkRowActionSpec("connected")).toEqual({
      primary: "disconnect",
      secondary: ["rename", "forget"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
    expect(getNetworkRowActionSpec("connected", { hasAlias: true })).toEqual({
      primary: "disconnect",
      secondary: ["rename", "reset-name", "forget"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
    expect(getNetworkRowActionSpec("connected", { hasAlias: true, isSaved: false })).toEqual({
      primary: "disconnect",
      secondary: ["rename", "reset-name"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
  });

  it("returns Disconnect first without Nickname, Reset, or Forget for a generic hidden connected network", () => {
    expect(getNetworkRowActionSpec("connected-hidden")).toEqual({
      primary: "disconnect",
      secondary: [],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
    expect(getNetworkRowActionSpec("connected-hidden", { hasAlias: true })).toEqual({
      primary: "disconnect",
      secondary: [],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
  });

  it("returns Connect first then Nickname/Reset + Forget for saved in-range networks", () => {
    expect(getNetworkRowActionSpec("saved-in-range")).toEqual({
      primary: "connect",
      secondary: ["rename", "forget"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
    expect(getNetworkRowActionSpec("saved-in-range", { hasAlias: true })).toEqual({
      primary: "connect",
      secondary: ["rename", "reset-name", "forget"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
  });

  it("returns Connect first with Nickname and optional Reset for new open and secured networks", () => {
    expect(getNetworkRowActionSpec("new-open")).toEqual({
      primary: "connect",
      secondary: ["rename"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
    expect(getNetworkRowActionSpec("new-secured", { hasAlias: true })).toEqual({
      primary: "connect",
      secondary: ["rename", "reset-name"],
      global: ["refresh", "toggle-power", "join-other", "open-settings"],
    });
  });

  it("returns Refresh Networks as primary then Nickname/Reset + Forget for out-of-range saved networks", () => {
    expect(getNetworkRowActionSpec("saved-out-of-range")).toEqual({
      primary: "refresh",
      secondary: ["rename", "forget"],
      global: ["toggle-power", "join-other", "open-settings"],
    });
    expect(getNetworkRowActionSpec("saved-out-of-range", { hasAlias: true })).toEqual({
      primary: "refresh",
      secondary: ["rename", "reset-name", "forget"],
      global: ["toggle-power", "join-other", "open-settings"],
    });
  });
});

describe("formatSignalLabel", () => {
  it("formats RSSI brackets as signal quality percentages", () => {
    expect(formatSignalLabel(null)).toBe("Out of Range");
    expect(formatSignalLabel(-45)).toBe("Excellent (92%)");
    expect(formatSignalLabel(-60)).toBe("Good (67%)");
    expect(formatSignalLabel(-72)).toBe("Fair (47%)");
    expect(formatSignalLabel(-85)).toBe("Weak (25%)");
  });
});

describe("security validation and AppleScript escaping with hostile SSIDs", () => {
  it("validates interface names strictly", () => {
    expect(assertValidInterface("en0")).toBe("en0");
    expect(() => assertValidInterface("en0; whoami")).toThrow(/Invalid Wi-Fi interface name/);
    expect(() => assertValidInterface("")).toThrow(/Invalid Wi-Fi interface name/);
  });

  it("accepts hostile SSIDs without NUL bytes and rejects empty or NUL SSIDs", () => {
    for (const ssid of HOSTILE_SSIDS) {
      expect(assertValidSsid(ssid)).toBe(ssid);
    }
    expect(() => assertValidSsid("")).toThrow(/empty/);
    expect(() => assertValidSsid("bad\0ssid")).toThrow(/NUL/);
  });

  it("escapes quotes, backslashes, newlines, shell tokens, emoji, and 32-byte strings for AppleScript", () => {
    expect(escapeAppleScriptString('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(escapeAppleScriptString("line1\nline2")).toBe('"line1" & linefeed & "line2"');
    expect(escapeAppleScriptString("line1\r\nline2")).toBe('"line1" & return & linefeed & "line2"');
    expect(() => escapeAppleScriptString("bad\0")).toThrow(/NUL/);

    for (const ssid of HOSTILE_SSIDS) {
      const escaped = escapeAppleScriptString(ssid);
      expect(escaped.startsWith('"')).toBe(true);
      expect(escaped.endsWith('"')).toBe(true);
    }
  });

  it("builds forget-network AppleScript using argv and quoted form of without interpolating SSID into script source", () => {
    for (const ssid of HOSTILE_SSIDS) {
      const { script, args } = buildForgetNetworkAppleScript("en0", ssid);
      expect(args).toEqual(["en0", ssid]);
      expect(script).toContain("on run argv");
      expect(script).toContain("quoted form of ifaceName");
      expect(script).toContain("quoted form of networkSsid");
      expect(script).toContain("with administrator privileges");
      expect(script).not.toContain(ssid);
    }
  });
});

describe("single-process JXA snapshot, scan deduplication, and command wrappers", () => {
  beforeEach(() => {
    mockExecFile.mockReset();
    mockRunAppleScript.mockReset();
  });

  it("fetches a complete cached or full snapshot in a single osascript process", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        cb(
          null,
          JSON.stringify({
            interfaceName: "en0",
            powerOn: true,
            isAssociated: true,
            currentSsid: null,
            currentRssi: -51,
            currentNoise: -94,
            currentChannel: 11,
            currentSecurityCode: 4,
            knownSsids: ["Home-Fiber-5G", "Zeta-Hotel"],
            networks: [
              { ssid: "Home-Fiber-5G", rssi: -52, noise: -94, channel: 11, securityCodes: [4] },
              { ssid: "Guest-Open", rssi: -64, noise: -92, channel: 6, securityCodes: [0] },
            ],
          }),
          "",
        );
      },
    );

    const cachedState = await getWifiSnapshot("cached");
    expect(mockExecFile).toHaveBeenCalledTimes(1);
    expect(mockExecFile).toHaveBeenCalledWith(
      OSASCRIPT_BIN,
      ["-l", "JavaScript", "-e", expect.stringContaining("function run(argv)"), "cached"],
      expect.any(Object),
      expect.any(Function),
    );
    expect(cachedState.interfaceName).toBe("en0");
    // Cached scan also resolves an unambiguous saved network to avoid Connected Network flash on reopen
    expect(cachedState.currentSsid).toBe("Home-Fiber-5G");
    expect(cachedState.hasHiddenConnectedNetwork).toBe(false);
    expect(cachedState.availableKnownNetworks).toHaveLength(1);
    expect(cachedState.availableKnownNetworks[0]?.status).toBe("connected");
    expect(cachedState.availableNetworks.map((n) => n.ssid)).toEqual(["Guest-Open"]);
    expect(cachedState.outOfRangeKnownNetworks.map((n) => n.ssid)).toEqual(["Zeta-Hotel"]);

    // Fresh full scan resolves the unambiguous saved network
    const fullState = await getWifiSnapshot("full");
    expect(fullState.currentSsid).toBe("Home-Fiber-5G");
    expect(fullState.hasHiddenConnectedNetwork).toBe(false);
    expect(fullState.availableKnownNetworks[0]?.status).toBe("connected");
  });

  it("falls back to listKnownNetworks when CoreWLAN reports knownSsidsAvailable: false", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        if (args[0] === "-listpreferredwirelessnetworks") {
          cb(null, REAL_CAPTURED_PREFERRED_NETWORKS, "");
          return;
        }
        cb(
          null,
          JSON.stringify({
            interfaceName: "en0",
            powerOn: true,
            isAssociated: false,
            currentSsid: null,
            knownSsidsAvailable: false,
            knownSsids: [],
            networks: [],
          }),
          "",
        );
      },
    );

    const state = await getWifiSnapshot("full");
    expect(state.knownSsidsAvailable).toBe(true);
    expect(state.knownSsids).toContain("Home-Fiber-5G");
  });

  it("deduplicates concurrent full scanCoreWlan calls so overlapping scans cannot occur", async () => {
    let resolveScan: ((err: Error | null, stdout: string, stderr: string) => void) | undefined;
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        resolveScan = cb;
      },
    );

    const p1 = scanCoreWlan("full");
    expect(isScanInFlight()).toBe(true);
    const p2 = scanCoreWlan("full");

    expect(p1).toBe(p2);
    expect(mockExecFile).toHaveBeenCalledTimes(1);

    resolveScan?.(
      null,
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: false,
        currentSsid: null,
        knownSsids: [],
        networks: [],
      }),
      "",
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
    expect(isScanInFlight()).toBe(false);
  });

  it("passes hostile SSIDs via execFile argument array, never shell strings", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        cb(null, "", "");
      },
    );

    for (const ssid of HOSTILE_SSIDS) {
      await connectToNetwork("en0", ssid);
      expect(mockExecFile).toHaveBeenLastCalledWith(
        NETWORKSETUP_BIN,
        ["-setairportnetwork", "en0", ssid],
        expect.objectContaining({ timeout: expect.any(Number) }),
        expect.any(Function),
      );
    }
  });

  it("throws when networksetup -setairportnetwork prints an error despite exit code 0", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        cb(null, "Could not find network FakeNet.\n", "");
      },
    );

    await expect(connectToNetwork("en0", "FakeNet")).rejects.toThrow("Could not find network FakeNet.");
  });

  it("wraps hardware ports, preferred networks, airport power, disconnect, and forget cleanly", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        if (args[0] === "-listallhardwareports") {
          cb(null, REAL_CAPTURED_HARDWARE_PORTS, "");
        } else if (args[0] === "-getairportpower") {
          cb(null, "Wi-Fi Power (en0): On\n", "");
        } else if (args[0] === "-listpreferredwirelessnetworks") {
          cb(null, REAL_CAPTURED_PREFERRED_NETWORKS, "");
        } else {
          cb(null, "", "");
        }
      },
    );
    mockRunAppleScript.mockResolvedValue("");

    expect(await getWifiInterface()).toBe("en0");
    expect(await getWifiPower("en0")).toBe(true);
    expect(await listKnownNetworks("en0")).toEqual([
      "Home-Fiber-5G",
      "Coffee-Shop-Guest",
      "Phone Hotspot 5G",
      "  Leading-Space-SSID",
    ]);

    await setWifiPower("en0", false);
    expect(mockExecFile).toHaveBeenLastCalledWith(
      NETWORKSETUP_BIN,
      ["-setairportpower", "en0", "off"],
      expect.any(Object),
      expect.any(Function),
    );

    await disconnectCurrentNetwork();
    expect(mockExecFile).toHaveBeenLastCalledWith(
      OSASCRIPT_BIN,
      ["-l", "JavaScript", "-e", expect.stringContaining("disassociate")],
      expect.any(Object),
      expect.any(Function),
    );

    await forgetKnownNetwork("en0", HOSTILE_SSIDS[0]);
    expect(mockRunAppleScript).toHaveBeenCalledWith(
      expect.stringContaining("with administrator privileges"),
      ["en0", HOSTILE_SSIDS[0]],
      expect.objectContaining({ timeout: 60_000 }),
    );
  });

  it("propagates NSError on failed full CoreWLAN scans instead of returning empty success", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout?: string, stderr?: string) => void,
      ) => {
        cb(new Error("CoreWLAN scan failed."));
      },
    );

    await expect(scanCoreWlan("full")).rejects.toThrow(/CoreWLAN scan failed/);
    expect(mockExecFile).toHaveBeenCalledWith(
      OSASCRIPT_BIN,
      ["-l", "JavaScript", "-e", expect.stringContaining("scanForNetworksWithNameError($(), scanErr)"), "full"],
      expect.any(Object),
      expect.any(Function),
    );
  });

  it("does not reuse a pre-action in-flight full scan after invalidateInFlightScan or fresh=true", async () => {
    const callbacks: ((err: Error | null, stdout: string, stderr: string) => void)[] = [];
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        callbacks.push(cb);
      },
    );

    const scanA = scanCoreWlan("full");
    expect(callbacks).toHaveLength(1);

    invalidateInFlightScan();
    expect(isScanInFlight()).toBe(false);

    const scanB = scanCoreWlan("full", { fresh: true });
    const scanBCoalesced = scanCoreWlan("full");
    expect(scanB).not.toBe(scanA);
    expect(scanBCoalesced).toBe(scanB);
    expect(callbacks).toHaveLength(2);

    const makeStdout = (powerOn: boolean) =>
      JSON.stringify({
        interfaceName: "en0",
        powerOn,
        isAssociated: false,
        currentSsid: null,
        knownSsids: [],
        networks: [],
      });

    // Resolving scanA must not clear scanB's in-flight tracking
    callbacks[0](null, makeStdout(true), "");
    expect((await scanA).powerOn).toBe(true);
    expect(isScanInFlight()).toBe(true);

    callbacks[1](null, makeStdout(false), "");
    expect((await scanB).powerOn).toBe(false);
    expect(isScanInFlight()).toBe(false);
  });

  it("resolves real node:child_process promisified execFile to { stdout, stderr }", async () => {
    const actual = await vi.importActual<typeof import("node:child_process")>("node:child_process");
    const actualPromisifiedExecFile = promisify(actual.execFile);
    const result = await actualPromisifiedExecFile("/bin/echo", ["ok"]);
    expect(result.stdout).toBe("ok\n");
    expect(result.stderr).toBe("");
  });
});

describe("mergeCachedStageSnapshot", () => {
  const baseState: WifiState = {
    interfaceName: "en0",
    isPowerOn: true,
    isAssociated: true,
    currentSsid: "Home-Fiber-5G",
    currentRssi: -52,
    currentChannel: 11,
    currentSecurity: "WPA2/WPA3 Personal",
    hasHiddenConnectedNetwork: false,
    isRedacted: false,
    knownSsids: ["Home-Fiber-5G", "Zeta-Hotel"],
    availableKnownNetworks: [
      {
        ssid: "Home-Fiber-5G",
        status: "connected",
        rssi: -52,
        security: "WPA2/WPA3 Personal",
        isSecured: true,
      },
    ],
    availableNetworks: [
      {
        ssid: "Guest-Open",
        rssi: -68,
        noise: -92,
        channel: 6,
        security: "Open",
        isSecured: false,
        securityCodes: [0],
      },
    ],
    outOfRangeKnownNetworks: [
      { ssid: "Zeta-Hotel", status: "out-of-range", rssi: null, security: null, isSecured: null },
    ],
    fetchedAt: 1_000,
  };

  it("preserves prior Stage 1 cached rows when Stage 2 OS kernel cache is empty and confirmed identity matches", () => {
    const confirmedEmptyCacheNext: WifiState = {
      ...baseState,
      currentSsid: "Home-Fiber-5G",
      currentRssi: -55,
      hasHiddenConnectedNetwork: false,
      availableKnownNetworks: [],
      availableNetworks: [],
      outOfRangeKnownNetworks: [
        { ssid: "Home-Fiber-5G", status: "out-of-range", rssi: null, security: null, isSecured: null },
        { ssid: "Zeta-Hotel", status: "out-of-range", rssi: null, security: null, isSecured: null },
      ],
      fetchedAt: 2_000,
    };

    const mergedConfirmed = mergeCachedStageSnapshot(baseState, confirmedEmptyCacheNext);
    expect(mergedConfirmed.availableKnownNetworks).toEqual(baseState.availableKnownNetworks);
    expect(mergedConfirmed.availableNetworks).toEqual(baseState.availableNetworks);
    expect(mergedConfirmed.currentRssi).toBe(-55);
    expect(mergedConfirmed.hasHiddenConnectedNetwork).toBe(false);
  });

  it("demotes connected identity to generic Connected Network when Stage 2 OS kernel cache is empty and currentSsid is null", () => {
    const unconfirmedEmptyCacheNext: WifiState = {
      ...baseState,
      currentSsid: null,
      currentRssi: -62,
      hasHiddenConnectedNetwork: true,
      availableKnownNetworks: [],
      availableNetworks: [],
      outOfRangeKnownNetworks: [
        { ssid: "Home-Fiber-5G", status: "out-of-range", rssi: null, security: null, isSecured: null },
        { ssid: "Zeta-Hotel", status: "out-of-range", rssi: null, security: null, isSecured: null },
      ],
      fetchedAt: 2_000,
    };

    const mergedUnconfirmed = mergeCachedStageSnapshot(baseState, unconfirmedEmptyCacheNext);
    expect(mergedUnconfirmed.hasHiddenConnectedNetwork).toBe(true);
    expect(mergedUnconfirmed.currentSsid).toBeNull();
    expect(mergedUnconfirmed.currentRssi).toBe(-62);
    expect(mergedUnconfirmed.availableKnownNetworks.map((n) => n.status)).toEqual(["in-range"]);
    expect(mergedUnconfirmed.availableNetworks).toEqual(baseState.availableNetworks);
  });

  it("replaces immediately when Wi-Fi power turns off, association changes, or new scans arrive", () => {
    const powerOffNext: WifiState = {
      ...baseState,
      isPowerOn: false,
      isAssociated: false,
      availableKnownNetworks: [],
      availableNetworks: [],
      fetchedAt: 2_000,
    };
    expect(mergeCachedStageSnapshot(baseState, powerOffNext).isPowerOn).toBe(false);

    const disconnectedNext: WifiState = {
      ...baseState,
      isAssociated: false,
      currentSsid: null,
      availableKnownNetworks: [],
      availableNetworks: [],
      fetchedAt: 2_000,
    };
    expect(mergeCachedStageSnapshot(baseState, disconnectedNext).isAssociated).toBe(false);

    const populatedNext: WifiState = {
      ...baseState,
      availableNetworks: [],
      hasScanResults: true,
      fetchedAt: 2_000,
    };
    expect(mergeCachedStageSnapshot(baseState, populatedNext).fetchedAt).toBe(2_000);
  });

  it("replaces stale rows immediately when next.isRedacted is true", () => {
    const redactedNext: WifiState = {
      ...baseState,
      isRedacted: true,
      currentSsid: null,
      hasHiddenConnectedNetwork: true,
      availableKnownNetworks: [],
      availableNetworks: [],
      outOfRangeKnownNetworks: [
        { ssid: "Home-Fiber-5G", status: "out-of-range", rssi: null, security: null, isSecured: null },
        { ssid: "Zeta-Hotel", status: "out-of-range", rssi: null, security: null, isSecured: null },
      ],
      hasScanResults: false,
      fetchedAt: 2_000,
    };

    const merged = mergeCachedStageSnapshot(baseState, redactedNext);
    expect(merged.isRedacted).toBe(true);
    expect(merged.availableNetworks).toEqual([]);
    expect(merged.availableKnownNetworks).toEqual([]);
  });

  it("preserves prior availableNetworks when buildWifiSections synthesizes only the connected row on an empty cache", () => {
    const emptyScan = parseCoreWlanScanOutput(
      JSON.stringify({
        interfaceName: "en0",
        powerOn: true,
        isAssociated: true,
        currentSsid: "Home-Fiber-5G",
        currentRssi: -54,
        currentNoise: -94,
        currentChannel: 11,
        currentSecurityCode: 4,
        knownSsids: ["Home-Fiber-5G", "Zeta-Hotel"],
        networks: [],
      }),
    );
    const sections = buildWifiSections({ knownSsids: emptyScan.knownSsids, scan: emptyScan });
    const synthesizedEmptyCacheNext: WifiState = {
      ...baseState,
      currentSsid: sections.resolvedCurrentSsid,
      currentRssi: -54,
      hasHiddenConnectedNetwork: sections.hasHiddenConnectedNetwork,
      isRedacted: emptyScan.isRedacted,
      availableKnownNetworks: sections.availableKnownNetworks,
      availableNetworks: sections.availableNetworks,
      outOfRangeKnownNetworks: sections.outOfRangeKnownNetworks,
      hasScanResults: emptyScan.networks.length > 0,
      fetchedAt: 2_000,
    };

    const merged = mergeCachedStageSnapshot(baseState, synthesizedEmptyCacheNext);
    expect(merged.availableNetworks).toEqual(baseState.availableNetworks);
    expect(merged.availableKnownNetworks).toEqual([
      {
        ssid: "Home-Fiber-5G",
        status: "connected",
        rssi: -54,
        security: "WPA2 Personal",
        isSecured: true,
        isInferredConnection: false,
        isSaved: true,
      },
    ]);
  });

  it("uses incoming connected row and retains non-duplicate cached rows when authoritative SSID switches on an empty cache", () => {
    const switchedEmptyCacheNext: WifiState = {
      ...baseState,
      currentSsid: "Zeta-Hotel",
      currentRssi: -49,
      hasHiddenConnectedNetwork: false,
      availableKnownNetworks: [
        {
          ssid: "Zeta-Hotel",
          status: "connected",
          rssi: -49,
          security: "WPA2 Personal",
          isSecured: true,
          isInferredConnection: false,
          isSaved: true,
        },
      ],
      availableNetworks: [],
      outOfRangeKnownNetworks: [
        { ssid: "Home-Fiber-5G", status: "out-of-range", rssi: null, security: null, isSecured: null },
      ],
      hasScanResults: false,
      fetchedAt: 2_000,
    };

    const merged = mergeCachedStageSnapshot(baseState, switchedEmptyCacheNext);
    expect(merged.currentSsid).toBe("Zeta-Hotel");
    expect(merged.availableKnownNetworks.map((n) => [n.ssid, n.status, n.rssi])).toEqual([
      ["Zeta-Hotel", "connected", -49],
      ["Home-Fiber-5G", "in-range", -52],
    ]);
    expect(merged.outOfRangeKnownNetworks).toEqual([]);
    expect(merged.availableNetworks).toEqual(baseState.availableNetworks);
  });

  it("retains previous knownSsids when next.knownSsidsAvailable is false", () => {
    const unavailableProfilesNext: WifiState = {
      ...baseState,
      knownSsidsAvailable: false,
      knownSsids: [],
      availableKnownNetworks: [],
      availableNetworks: [],
      outOfRangeKnownNetworks: [],
      hasScanResults: false,
      fetchedAt: 2_000,
    };

    const merged = mergeCachedStageSnapshot(baseState, unavailableProfilesNext);
    expect(merged.knownSsids).toEqual(baseState.knownSsids);
    expect(merged.availableKnownNetworks).toEqual(baseState.availableKnownNetworks);
  });
});

describe("real SSID safety with local aliases", () => {
  beforeEach(() => {
    mockExecFile.mockReset();
    mockRunAppleScript.mockReset();
  });

  it("passes the real SSID to Connect, Disconnect, and Forget even when an alias is displayed", async () => {
    mockExecFile.mockImplementation(
      (
        _file: string,
        _args: string[],
        _opts: unknown,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => {
        cb(null, "", "");
      },
    );
    mockRunAppleScript.mockResolvedValue("");

    const realSsid = "ISP-Router-5G-8842";
    const displayAlias = "Home Wi-Fi";
    const hiddenDisplay = getNetworkDisplayInfo(realSsid, { [realSsid]: displayAlias });
    expect(hiddenDisplay).toEqual({
      title: displayAlias,
      keywords: [displayAlias],
      alias: displayAlias,
      hasAlias: true,
      isOriginalHidden: true,
    });

    await connectToNetwork("en0", realSsid);
    expect(mockExecFile).toHaveBeenLastCalledWith(
      NETWORKSETUP_BIN,
      ["-setairportnetwork", "en0", realSsid],
      expect.any(Object),
      expect.any(Function),
    );
    expect(mockExecFile.mock.calls.flat(2)).not.toContain(displayAlias);

    await disconnectCurrentNetwork();
    expect(mockExecFile).toHaveBeenLastCalledWith(
      OSASCRIPT_BIN,
      ["-l", "JavaScript", "-e", expect.stringContaining("disassociate")],
      expect.any(Object),
      expect.any(Function),
    );

    await forgetKnownNetwork("en0", realSsid);
    expect(mockRunAppleScript).toHaveBeenCalledWith(
      expect.stringContaining("with administrator privileges"),
      ["en0", realSsid],
      expect.objectContaining({ timeout: 60_000 }),
    );
    expect(mockRunAppleScript.mock.calls.flat(2)).not.toContain(displayAlias);
  });
});
