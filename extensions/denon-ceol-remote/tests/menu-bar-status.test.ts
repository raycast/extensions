import { describe, expect, it } from "vitest";
import { getMenuBarStatusPresentation } from "../src/lib/menu-bar-status";

const RAYCAST_PRIMARY_TEXT = "raycast-primary-text";
const RAYCAST_SECONDARY_TEXT = "raycast-secondary-text";
const RAYCAST_RED = "raycast-red";

describe("getMenuBarStatusPresentation", () => {
  it("fades the icon and hides the title when the receiver is in standby", () => {
    expect(
      getMenuBarStatusPresentation({
        power: "standby",
        volume: 12,
        muted: false,
      }),
    ).toMatchObject({
      title: undefined,
      iconTintColor: RAYCAST_SECONDARY_TEXT,
      tooltip: "Denon CEOL: standby",
      powerLabel: "Standby",
      volumeLabel: "12",
      muteLabel: "Off",
    });
  });

  it("shows the volume number next to the icon when the receiver is on", () => {
    expect(
      getMenuBarStatusPresentation({
        power: "on",
        volume: 9,
        muted: true,
      }),
    ).toMatchObject({
      title: "9",
      iconTintColor: RAYCAST_PRIMARY_TEXT,
      tooltip: "Denon CEOL: volume 9, muted",
      powerLabel: "On",
      volumeLabel: "9",
      muteLabel: "On",
    });
  });

  it("keeps unknown status readable without showing a title", () => {
    expect(
      getMenuBarStatusPresentation({
        power: "unknown",
        volume: null,
        muted: null,
      }),
    ).toMatchObject({
      title: undefined,
      iconTintColor: RAYCAST_PRIMARY_TEXT,
      tooltip: "Denon CEOL: status unknown",
      powerLabel: "Unknown",
      volumeLabel: "Unknown",
      muteLabel: "Unknown",
    });
  });

  it("reports load errors without showing a title", () => {
    expect(getMenuBarStatusPresentation(null, "Connection failed")).toMatchObject(
      {
        title: undefined,
        iconTintColor: RAYCAST_RED,
        tooltip: "Denon CEOL: Connection failed",
        powerLabel: "Unknown",
        volumeLabel: "Unknown",
        muteLabel: "Unknown",
      },
    );
  });
});
