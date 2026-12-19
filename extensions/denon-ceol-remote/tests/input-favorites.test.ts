import { describe, expect, it } from "vitest";
import {
  filterFavoriteInputOptions,
  parseFavoriteInputs,
  stringifyFavoriteInputs,
  toggleFavoriteInput,
} from "../src/lib/input-favorites";
import { DENON_INPUT_OPTIONS } from "../src/lib/format";

describe("parseFavoriteInputs", () => {
  it("returns no favorites for blank storage", () => {
    expect(parseFavoriteInputs(undefined)).toEqual([]);
    expect(parseFavoriteInputs("")).toEqual([]);
  });

  it("keeps supported inputs in Denon option order", () => {
    expect(parseFavoriteInputs('["CD","IRADIO","UNKNOWN","CD"]')).toEqual([
      "IRADIO",
      "CD",
    ]);
  });

  it("ignores malformed storage", () => {
    expect(parseFavoriteInputs("{bad json")).toEqual([]);
  });
});

describe("stringifyFavoriteInputs", () => {
  it("stores unique supported inputs in Denon option order", () => {
    expect(stringifyFavoriteInputs(["CD", "IRADIO", "CD"])).toBe(
      '["IRADIO","CD"]',
    );
  });
});

describe("toggleFavoriteInput", () => {
  it("adds an input that is not favorited", () => {
    expect(toggleFavoriteInput(["IRADIO"], "CD")).toEqual(["IRADIO", "CD"]);
  });

  it("removes an input that is already favorited", () => {
    expect(toggleFavoriteInput(["IRADIO", "CD"], "IRADIO")).toEqual(["CD"]);
  });
});

describe("filterFavoriteInputOptions", () => {
  it("returns only favorite input options", () => {
    expect(
      filterFavoriteInputOptions(DENON_INPUT_OPTIONS, ["CD"]).map(
        (input) => input.label,
      ),
    ).toEqual(["CD"]);
  });
});
