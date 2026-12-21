import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { describe, expect, it, vi } from "vitest";

import { showToastKeepassxcCliErrors } from "./cli-errors";

vi.mock("@raycast/api", () => import("../../test/support/raycast-api"));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

describe("showToastKeepassxcCliErrors", () => {
  it("shows the short message of the error in a failure toast", () => {
    showToastKeepassxcCliErrors(new Error("Error while reading the database: Invalid credentials were provided"));
    expect(showToast).toHaveBeenCalledWith(Toast.Style.Failure, "Error", "Invalid Credentials");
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
