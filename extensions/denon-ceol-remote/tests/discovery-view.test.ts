import { describe, expect, it } from "vitest";
import { formatDiscoverySubtitle } from "../src/lib/discovery-view";

describe("formatDiscoverySubtitle", () => {
  it("omits placeholder unknown metadata", () => {
    expect(
      formatDiscoverySubtitle({
        name: "Denon AirPlay",
        manufacturer: "unknown",
        modelName: "unknown",
        host: "192.168.1.33",
        source: "bonjour",
      }),
    ).toBe("Bonjour");
  });

  it("keeps useful device metadata", () => {
    expect(
      formatDiscoverySubtitle({
        name: "Denon CEOL piccolo",
        manufacturer: "DENON",
        modelName: "DRA-N5",
        host: "192.168.1.32",
        source: "ssdp",
      }),
    ).toBe("DENON • DRA-N5 • SSDP");
  });
});
