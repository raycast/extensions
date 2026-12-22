import { showFailureToast } from "@raycast/utils";
import { describe, expect, it, vi } from "vitest";

import { showToastKeepassxcCliErrors } from "./cli-errors";

vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

describe("showToastKeepassxcCliErrors", () => {
  it("shows diagnostic actions without including private CLI output for a known error", () => {
    showToastKeepassxcCliErrors(new Error("Invalid credentials for /private/example.kdbx"));
    expect(showFailureToast).toHaveBeenCalledWith(new Error("Invalid Credentials"), {
      title: "Error",
      message: "Invalid Credentials",
    });
  });

  it("shows an unknown error with the action to copy the logs or report it", () => {
    const error = new Error("Error while reading the database: No root group");
    showToastKeepassxcCliErrors(error, "test");
    expect(showFailureToast).toHaveBeenCalledWith(error, {
      title: "test",
      message: "Error while reading the database: No root group",
    });
  });
});
