import { preferences } from "../../package.json";
import { EXPIRY, REPLACEMENTS, replaceExpiredVoice } from "./expired";

const BRIAN = "nPczCjzI2devNBz1zQrb";
const SAWYER = "8dEUmyPMdDdK91vboYih";
const ZOE = "9BWtsMINqrJLrRacOk9x";

const voice = preferences.find((preference) => preference.name === "voiceId");
const offered = voice?.data?.map((option) => option.value) ?? [];

describe("replaceExpiredVoice", () => {
  it("keeps the original voice until it expires", () => {
    expect(replaceExpiredVoice(BRIAN, EXPIRY - 1)).toBe(BRIAN);
  });

  it("switches to the replacement from December 31, 2026", () => {
    expect(replaceExpiredVoice(BRIAN, Date.parse("2026-12-31T00:00:00Z"))).toBe(SAWYER);
  });

  it("keeps any other voice", () => {
    expect(replaceExpiredVoice(ZOE, EXPIRY)).toBe(ZOE);
  });
});

describe("voice preference", () => {
  it("offers every voice that has a replacement, and the default", () => {
    expect(offered).toHaveLength(20);
    expect(offered).toEqual(expect.arrayContaining(Object.keys(REPLACEMENTS)));
    expect(offered).toContain(voice?.default);
  });

  it("maps each voice to its own replacement, which does not expire", () => {
    const replacements = Object.values(REPLACEMENTS);
    expect(new Set(replacements).size).toBe(18);
    replacements.forEach((id) => {
      expect(id).toMatch(/^[A-Za-z0-9]{20}$/);
      expect(REPLACEMENTS).not.toHaveProperty(id);
    });
  });
});
