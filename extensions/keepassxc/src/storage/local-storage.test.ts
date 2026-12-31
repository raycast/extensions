import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readJson, showStorageError } from "./local-storage";

vi.mock("@raycast/api", async () => ({
  LocalStorage: (await import("../../test/support/local-storage")).createLocalStorage(),
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

beforeEach(async () => {
  await LocalStorage.clear();
});

describe("readJson", () => {
  it("reads a stored value", async () => {
    await LocalStorage.setItem("key", JSON.stringify({ length: 20 }));
    expect(await readJson("key", {})).toEqual({ length: 20 });
  });

  it("returns the fallback if the value isn't stored or can't be read", async () => {
    expect(await readJson("key", [])).toEqual([]);
    await LocalStorage.setItem("key", '["a"');
    expect(await readJson("key", [])).toEqual([]);
  });
});

describe("showStorageError", () => {
  it("shows the error in a failure toast, with the action to copy the logs or report it", () => {
    const error = new Error("Disk full");
    showStorageError(error);
    expect(showFailureToast).toHaveBeenCalledWith(error, { title: "Couldn't Access Local Storage" });
  });
});
