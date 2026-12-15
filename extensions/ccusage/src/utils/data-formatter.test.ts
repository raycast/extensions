import { formatTokens } from "./data-formatter";

jest.mock("@raycast/api", () => ({}), { virtual: true });

it("formats tokens with K, M, B and T suffixes", () => {
  expect(formatTokens(undefined)).toBe("0");
  expect(formatTokens(999)).toBe("999");
  expect(formatTokens(73_830)).toBe("73.83K");
  expect(formatTokens(73_830_000)).toBe("73.83M");
  expect(formatTokens(37_734_270_428)).toBe("37.73B");
  expect(formatTokens(1_250_000_000_000)).toBe("1.25T");
});
