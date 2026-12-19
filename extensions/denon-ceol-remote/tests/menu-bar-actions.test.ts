import { describe, expect, it } from "vitest";
import {
  MENU_BAR_FAVORITE_INPUTS_SECTION_TITLE,
  getMenuBarInputActions,
  MENU_BAR_CONTROL_ACTIONS,
} from "../src/lib/menu-bar-actions";

describe("menu bar actions", () => {
  it("keeps the existing power, volume, and mute controls", () => {
    expect(MENU_BAR_CONTROL_ACTIONS.map((action) => action.title)).toEqual([
      "Power on",
      "Standby",
      "Volume up",
      "Volume down",
      "Mute on",
      "Mute off",
    ]);
  });

  it("includes only favorite input switching actions", () => {
    expect(getMenuBarInputActions(["CD", "IRADIO"])).toEqual([
      {
        title: "Internet Radio",
        command: "SIIRADIO",
        successTitle: "Input switch to Internet Radio sent",
      },
      {
        title: "CD",
        command: "SICD",
        successTitle: "Input switch to CD sent",
      },
    ]);
  });

  it("hides input switching actions when no inputs are favorited", () => {
    expect(getMenuBarInputActions([])).toEqual([]);
  });

  it("labels the menu bar input section as favorite inputs", () => {
    expect(MENU_BAR_FAVORITE_INPUTS_SECTION_TITLE).toBe("Favorite Inputs");
  });
});
