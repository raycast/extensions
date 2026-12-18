import { describe, expect, it } from "vitest";

import { searchCities } from "./cities";

function names(query: string) {
  return searchCities(query).map((city) => city.name);
}

describe("searchCities", () => {
  it("finds nothing for a blank query", () => {
    expect(searchCities("  ")).toEqual([]);
  });

  it("matches city names regardless of case", () => {
    expect(names("san francisco")).toEqual(["San Francisco"]);
  });

  it("matches time zone names written with spaces", () => {
    expect(names("los angeles")).toContain("San Francisco");
  });

  it("ignores accents", () => {
    expect(names("sao paulo")).toContain("São Paulo");
  });

  it("matches countries", () => {
    expect(names("japan")).toEqual(expect.arrayContaining(["Tokyo", "Osaka"]));
  });

  it("lists cities whose name starts with the query first", () => {
    const results = names("lon");
    expect(results[0]).toBe("London");
    expect(results).toContain("Barcelona");
  });
});
