import { describe, expect, it } from "vitest";
import { createDeeplink, macroIdFromContext, NO_MACRO_ID_MESSAGE } from "./deeplink";

const target = { owner: "some_author", extension: "midi-macros", command: "fire-macro" };

describe("createDeeplink", () => {
  it("addresses a command by owner, extension and name", () => {
    expect(createDeeplink(target)).toBe("raycast://extensions/some_author/midi-macros/fire-macro");
  });

  it("passes the context as URL-encoded JSON", () => {
    expect(createDeeplink({ ...target, context: { label: "A & B" } })).toBe(
      "raycast://extensions/some_author/midi-macros/fire-macro?context=%7B%22label%22%3A%22A%20%26%20B%22%7D",
    );
  });

  it("adds the launch type before the context", () => {
    expect(createDeeplink({ ...target, launchType: "background", context: { label: "A" } })).toBe(
      "raycast://extensions/some_author/midi-macros/fire-macro?launchType=background&context=%7B%22label%22%3A%22A%22%7D",
    );
  });

  it("uses another Raycast scheme when given one", () => {
    expect(createDeeplink({ ...target, scheme: "raycast-beta" })).toBe(
      "raycast-beta://extensions/some_author/midi-macros/fire-macro",
    );
  });
});

describe("macroIdFromContext", () => {
  it("reads the macro id a Quicklink carries as presetId", () => {
    expect(macroIdFromContext({ presetId: "abc-123" })).toBe("abc-123");
  });

  it("returns undefined for a direct launch with no context", () => {
    expect(macroIdFromContext(undefined)).toBeUndefined();
    expect(macroIdFromContext({})).toBeUndefined();
  });

  it("ignores a blank or non-string presetId", () => {
    expect(macroIdFromContext({ presetId: "  " })).toBeUndefined();
    expect(macroIdFromContext({ presetId: 42 })).toBeUndefined();
  });
});

describe("NO_MACRO_ID_MESSAGE", () => {
  it("points a direct launch at creating a Quicklink from Search Macros", () => {
    expect(NO_MACRO_ID_MESSAGE).toBe("Create a Quicklink from Search Macros to fire a macro");
  });
});
