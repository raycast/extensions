import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted above every const, so the shared mocks go through
// vi.hoisted (see preferences.test.ts for the same pattern).
const { launchCommand, open, showHUD } = vi.hoisted(() => ({
  launchCommand: vi.fn(async () => {}),
  open: vi.fn(async () => {}),
  showHUD: vi.fn(async () => {}),
}));

vi.mock("@raycast/api", () => ({
  LaunchType: { UserInitiated: "userInitiated" },
  launchCommand,
  open,
  showHUD,
}));

vi.mock("../api/client", () => ({}));

import { openBrowseCommand } from "../widgetActions";
import { resolveWidgetFeed } from "../widgetFeeds";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("openBrowseCommand", () => {
  it("launches the feed's Browse command, user initiated", async () => {
    await openBrowseCommand(resolveWidgetFeed("desporto"));
    expect(launchCommand).toHaveBeenCalledWith({
      name: "section-desporto",
      type: "userInitiated",
    });
    expect(open).not.toHaveBeenCalled();
    expect(showHUD).not.toHaveBeenCalled();
  });

  it("opens the feed's page and says so when the command is turned off", async () => {
    // The message Raycast rejects with for a command disabled in its settings.
    launchCommand.mockRejectedValueOnce(
      new Error("No enabled command: caasols/publico/section-desporto"),
    );
    await openBrowseCommand(resolveWidgetFeed("desporto"));
    expect(open).toHaveBeenCalledWith("https://www.publico.pt/desporto");
    expect(showHUD).toHaveBeenCalledWith(
      "Browse Sports is turned off in Raycast, so this opened publico.pt",
    );
  });

  it("does not claim the command is turned off for any other failure", async () => {
    launchCommand.mockRejectedValueOnce(new Error("Something else"));
    await openBrowseCommand(resolveWidgetFeed("desporto"));
    expect(open).toHaveBeenCalledWith("https://www.publico.pt/desporto");
    expect(showHUD).toHaveBeenCalledWith(
      "Couldn't open Browse Sports, so this opened publico.pt",
    );
  });
});
