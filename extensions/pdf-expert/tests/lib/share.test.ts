import { describe, expect, it } from "vitest";
import {
  AIRDROP_SERVICE_ID,
  parseSharingServices,
  sortSharingServices,
} from "../../src/lib/share";

describe("parseSharingServices", () => {
  it("keeps entries with an id and a title", () => {
    const json = JSON.stringify([
      { id: "com.apple.share.Mail.compose", title: "Mail" },
      { id: AIRDROP_SERVICE_ID, title: "AirDrop" },
    ]);
    expect(parseSharingServices(json)).toEqual([
      { id: "com.apple.share.Mail.compose", title: "Mail" },
      { id: AIRDROP_SERVICE_ID, title: "AirDrop" },
    ]);
  });

  it("keeps the icon path when the service has one", () => {
    const json = JSON.stringify([
      { id: "a", title: "A", iconPath: "/tmp/icons/a.png" },
      { id: "b", title: "B", iconPath: null },
    ]);
    expect(parseSharingServices(json)).toEqual([
      { id: "a", title: "A", iconPath: "/tmp/icons/a.png" },
      { id: "b", title: "B" },
    ]);
  });

  it("drops malformed and duplicate entries", () => {
    const json = JSON.stringify([
      { id: "a", title: "A" },
      { id: null, title: "No Id" },
      { id: "b", title: "" },
      { id: "a", title: "A again" },
      "garbage",
    ]);
    expect(parseSharingServices(json)).toEqual([{ id: "a", title: "A" }]);
  });

  it("returns an empty list for output that is not a JSON array", () => {
    expect(parseSharingServices("")).toEqual([]);
    expect(parseSharingServices("{}")).toEqual([]);
    expect(parseSharingServices("not json")).toEqual([]);
  });
});

describe("sortSharingServices", () => {
  it("puts AirDrop first and keeps the system order for the rest", () => {
    const services = [
      { id: "com.apple.share.Mail.compose", title: "Mail" },
      { id: "com.apple.share.Messages.window", title: "Messages" },
      { id: AIRDROP_SERVICE_ID, title: "AirDrop" },
      { id: "com.apple.Notes.SharingExtension", title: "Notes" },
    ];
    expect(sortSharingServices(services).map((s) => s.title)).toEqual([
      "AirDrop",
      "Mail",
      "Messages",
      "Notes",
    ]);
  });

  it("leaves the list untouched when AirDrop is not available", () => {
    const services = [
      { id: "x", title: "X" },
      { id: "y", title: "Y" },
    ];
    expect(sortSharingServices(services)).toEqual(services);
  });
});
