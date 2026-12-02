import { describe, expect, test } from "bun:test";

import { addressError, recipientFields } from "./addresses";

describe("addressError", () => {
  test("asks for a recipient only where one is required", () => {
    expect(addressError("", true)).toBe("Add at least one recipient");
    expect(addressError(undefined, false)).toBeUndefined();
  });

  test("names the first entry that is not an email address", () => {
    expect(addressError("jane@client.test; bob, joe@client.test", true)).toBe("bob is not an email address");
  });
});

describe("recipientFields", () => {
  test("splits the fields and leaves out an empty Cc", () => {
    expect(recipientFields({ to: "jane@client.test, joe@client.test", cc: " " })).toEqual({
      to: ["jane@client.test", "joe@client.test"],
    });
    expect(recipientFields({ to: "jane@client.test", cc: "ops@client.test\nlegal@client.test" })).toEqual({
      to: ["jane@client.test"],
      cc: ["ops@client.test", "legal@client.test"],
    });
  });
});
