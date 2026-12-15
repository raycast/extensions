import { formatVisibility } from "../utils";

describe("formatVisibility", () => {
  test("uses the reported text for metric stations", () => {
    // RJCH "9999" decoded by CheckWX
    const visibility = { miles: 10, meters: 9999, text: "Greater than 10,000 meters" };
    expect(formatVisibility(visibility)).toBe("Greater than 10,000 meters");
  });

  test("uses the reported text for US stations", () => {
    // KTPA "10SM" decoded by CheckWX
    const visibility = { miles: 10, meters: 9999, text: "Greater than 10 miles" };
    expect(formatVisibility(visibility)).toBe("Greater than 10 miles");
  });

  test("shows both units when there is no text", () => {
    expect(formatVisibility({ miles: 3, meters: 4828 })).toBe("3 mi (4828 m)");
    expect(formatVisibility({ miles: 3, meters: 4828, text: " " })).toBe("3 mi (4828 m)");
  });

  test("shows 9999 in meters when there is no text", () => {
    expect(formatVisibility({ miles: 10, meters: 9999 })).toBe("Greater than 10,000 meters");
    expect(formatVisibility({ miles: 10, meters: "9999" })).toBe("Greater than 10,000 meters");
    expect(formatVisibility({ meters: 9999, text: "" })).toBe("Greater than 10,000 meters");
  });

  test("shows a single unit when only one is present", () => {
    expect(formatVisibility({ miles: 0.25 })).toBe("0.25 mi");
    expect(formatVisibility({ meters: 800 })).toBe("800 m");
  });

  test("keeps zero visibility", () => {
    expect(formatVisibility({ miles: 0, meters: 0 })).toBe("0 mi (0 m)");
  });

  test("returns N/A when visibility is missing", () => {
    expect(formatVisibility(undefined)).toBe("N/A");
    expect(formatVisibility({})).toBe("N/A");
  });
});
