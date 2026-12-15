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

  test("uses the raw METAR for the unit when there is no text", () => {
    const rjch = "RJCH 150030Z 27012KT 9999 FEW020 M02/M08 Q1012";
    const ktpa = "KTPA 150053Z 09006KT 10SM FEW250 22/17 A3010 RMK AO2 SLP193 T02220172";
    // CheckWX sends the same numbers for both
    expect(formatVisibility({ miles: 10, meters: 9999 }, rjch)).toBe("Greater than 10,000 meters");
    expect(formatVisibility({ miles: 10, meters: 9999 }, ktpa)).toBe("10 mi");
  });

  test("shows metric and CAVOK reports in meters when there is no text", () => {
    expect(formatVisibility({ miles: 2.49, meters: 4000 }, "EGLL 150050Z 22008KT 4000 BR OVC004 08/07 Q1021")).toBe(
      "4000 m",
    );
    expect(formatVisibility({ miles: 10, meters: 9999 }, "LFPG 150100Z 18005KT CAVOK 06/02 Q1025")).toBe(
      "Greater than 10,000 meters",
    );
  });

  test("shows both units when the raw METAR is missing", () => {
    expect(formatVisibility({ miles: 10, meters: 9999 })).toBe("10 mi (9999 m)");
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
