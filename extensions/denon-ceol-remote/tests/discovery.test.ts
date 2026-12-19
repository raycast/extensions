import { describe, expect, it } from "vitest";
import {
  extractSsdpLocation,
  isLikelyDenonDevice,
  mapBonjourServiceToCandidate,
  parseDeviceDescription,
} from "../src/lib/discovery";

describe("extractSsdpLocation", () => {
  it("extracts LOCATION from an SSDP response", () => {
    expect(
      extractSsdpLocation(
        [
          "HTTP/1.1 200 OK",
          "CACHE-CONTROL: max-age=1800",
          "LOCATION: http://192.168.1.32:8080/description.xml",
          "",
          "",
        ].join("\r\n"),
      ),
    ).toBe("http://192.168.1.32:8080/description.xml");
  });
});

describe("parseDeviceDescription", () => {
  it("parses friendly name, manufacturer, model, and host", () => {
    expect(
      parseDeviceDescription(
        "http://192.168.1.32:8080/description.xml",
        "<root><device><friendlyName>Denon CEOL piccolo</friendlyName><manufacturer>DENON</manufacturer><modelName>DRA-N5</modelName></device></root>",
      ),
    ).toEqual({
      name: "Denon CEOL piccolo",
      manufacturer: "DENON",
      modelName: "DRA-N5",
      host: "192.168.1.32",
      source: "ssdp",
    });
  });
});

describe("isLikelyDenonDevice", () => {
  it("accepts Denon DRA-N5 metadata", () => {
    expect(
      isLikelyDenonDevice({
        name: "Denon CEOL piccolo",
        manufacturer: "DENON",
        modelName: "DRA-N5",
        host: "192.168.1.32",
        source: "ssdp",
      }),
    ).toBe(true);
  });
});

describe("mapBonjourServiceToCandidate", () => {
  it("maps Denon-like Bonjour service data to a candidate", () => {
    expect(
      mapBonjourServiceToCandidate({
        name: "Denon DRA-N5",
        host: "denon.local",
        addresses: ["192.168.1.32"],
        type: "raop",
      }),
    ).toEqual({
      name: "Denon DRA-N5",
      manufacturer: "unknown",
      modelName: "unknown",
      host: "192.168.1.32",
      source: "bonjour",
    });
  });
});
