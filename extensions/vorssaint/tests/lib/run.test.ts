import { describe, expect, it } from "vitest";
import { ActionUnavailableError, checkPlan, isAccessibilityDenial, runPlan } from "../../src/lib/run";

describe("isAccessibilityDenial", () => {
  it.each([
    "execution error: System Events got an error: osascript is not allowed to send keystrokes. (1002)",
    "System Events got an error: osascript is not allowed assistive access. (-1719)",
    "execution error: An error of type -25211 has occurred. (-25211)",
  ])("recognises %j", (output) => {
    expect(isAccessibilityDenial(output)).toBe(true);
  });

  it("does not claim other failures", () => {
    expect(isAccessibilityDenial("syntax error: Expected end of line. (-2741)")).toBe(false);
    expect(isAccessibilityDenial("")).toBe(false);
  });
});

describe("runPlan", () => {
  it("refuses an unavailable plan with its hint", async () => {
    await expect(
      runPlan({ channel: "unavailable", reason: "shortcut-off", hint: "Turn it on." }),
    ).rejects.toEqual(new ActionUnavailableError("Turn it on."));
  });
});

describe("checkPlan", () => {
  it("refuses an unavailable plan before anything is sent", async () => {
    await expect(
      checkPlan({ channel: "unavailable", reason: "needs-links", hint: "Update the app." }),
    ).rejects.toEqual(new ActionUnavailableError("Update the app."));
  });

  it("lets a link through without asking whether the app runs", async () => {
    await expect(checkPlan({ channel: "link", url: "vorssaint://run/action.colorPicker" })).resolves.toBeUndefined();
  });
});
