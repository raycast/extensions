import { preferences } from "../../package.json";
import { replaceExpiredVoice } from "./expired";

const voice = preferences.find((preference) => preference.name === "voiceId");
const offered = voice?.data?.map((option) => option.value) ?? [];

describe("replaceExpiredVoice", () => {
  it("replaces a saved voice that expires", () => {
    expect(replaceExpiredVoice("nPczCjzI2devNBz1zQrb")).toBe("8dEUmyPMdDdK91vboYih");
  });

  it("keeps any other voice", () => {
    expect(replaceExpiredVoice("9BWtsMINqrJLrRacOk9x")).toBe("9BWtsMINqrJLrRacOk9x");
  });
});

describe("voice preference", () => {
  it("offers no expiring voice, by default or in the list", () => {
    expect(offered).toHaveLength(20);
    expect(offered).toContain(voice?.default);
    expect(offered.map(replaceExpiredVoice)).toEqual(offered);
  });
});
