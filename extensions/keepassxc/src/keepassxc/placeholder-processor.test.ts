import { describe, expect, it } from "vitest";

import { fillTotp, type RawEntry, resolvePlaceholders } from "./placeholder-processor";
import { getTotpCode } from "./totp";

const TOTP_URL = "otpauth://totp/Example?secret=JBSWY3DPEHPK3PXP";

describe("fillTotp", () => {
  it("replaces {TOTP} with the current code", () => {
    expect(fillTotp("pin-{TOTP}", TOTP_URL)).toBe(`pin-${getTotpCode(TOTP_URL)}`);
  });

  it.each(["", "not a TOTP URL"])("keeps the text when the TOTP URL is %j", (totpUrl) => {
    expect(fillTotp("pin-{TOTP}", totpUrl)).toBe("pin-{TOTP}");
  });
});

describe("resolvePlaceholders", () => {
  const entry: RawEntry = {
    uuid: "00000000000000000000000000000001",
    fields: new Map([
      ["Title", "Example"],
      ["Password", "{PASSWORD}"],
    ]),
  };

  it("ignores the case of the placeholders", () => {
    expect(resolvePlaceholders("{title} {Title}", entry, [entry])).toBe("Example Example");
  });

  it("stops at the maximum depth on circular placeholders", () => {
    expect(resolvePlaceholders("{PASSWORD}", entry, [entry])).toBe("{PASSWORD}");
  });

  it("resolves the fields the entries don't have to an empty text", () => {
    expect(resolvePlaceholders("[{NOTES}][{REF:N@T:Example}]", entry, [entry])).toBe("[][]");
  });
});
