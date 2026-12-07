import { describe, expect, it } from "vitest";
import {
  buildTikTokSettings,
  consentText,
  disclosureNotice,
  EMPTY_TIKTOK_VALUES,
  mergeCreatorInfo,
  TikTokFormValues,
  validateTikTok,
} from "./tiktok";

const info = (overrides = {}) => ({
  privacyLevelOptions: ["PUBLIC_TO_EVERYONE", "FOLLOWER_OF_CREATOR", "SELF_ONLY"],
  commentDisabled: false,
  duetDisabled: false,
  stitchDisabled: false,
  maxVideoPostDurationSec: 600,
  ...overrides,
});

const values = (overrides: Partial<TikTokFormValues> = {}): TikTokFormValues => ({
  ...EMPTY_TIKTOK_VALUES,
  tiktokPrivacy: "PUBLIC_TO_EVERYONE",
  ...overrides,
});

describe("EMPTY_TIKTOK_VALUES", () => {
  it("preselects nothing, as TikTok's Direct Post rules require", () => {
    expect(EMPTY_TIKTOK_VALUES.tiktokPrivacy).toBe("");
    expect(Object.values(EMPTY_TIKTOK_VALUES).filter((value) => value === true)).toEqual([]);
  });
});

describe("mergeCreatorInfo", () => {
  it("offers only what every selected account allows", () => {
    const merged = mergeCreatorInfo([
      info(),
      info({ privacyLevelOptions: ["SELF_ONLY", "PUBLIC_TO_EVERYONE"], duetDisabled: true }),
    ]);
    expect(merged?.privacyLevelOptions).toEqual(["PUBLIC_TO_EVERYONE", "SELF_ONLY"]);
    expect(merged?.duetDisabled).toBe(true);
    expect(merged?.commentDisabled).toBe(false);
  });

  it("is empty with no accounts", () => {
    expect(mergeCreatorInfo([])).toBeUndefined();
  });
});

describe("validateTikTok", () => {
  it("requires a privacy level the account offers", () => {
    expect(validateTikTok(values({ tiktokPrivacy: "" }), info()).tiktokPrivacy).toBeDefined();
    expect(validateTikTok(values({ tiktokPrivacy: "MUTUAL_FOLLOW_FRIENDS" }), info()).tiktokPrivacy).toBeDefined();
    expect(validateTikTok(values(), info())).toEqual({});
  });

  it("requires a disclosure type once disclosure is on", () => {
    expect(validateTikTok(values({ tiktokDisclose: true }), info()).tiktokDisclose).toBeDefined();
    expect(validateTikTok(values({ tiktokDisclose: true, tiktokYourBrand: true }), info())).toEqual({});
  });

  it("refuses private branded content", () => {
    const errors = validateTikTok(
      values({ tiktokPrivacy: "SELF_ONLY", tiktokDisclose: true, tiktokBrandedContent: true }),
      info(),
    );
    expect(errors.tiktokBrandedContent).toBeDefined();
  });
});

describe("buildTikTokSettings", () => {
  it("turns the allow boxes into disable flags", () => {
    const settings = buildTikTokSettings(
      values({ tiktokAllowComment: true, tiktokAllowDuet: true, tiktokAllowStitch: false }),
      info(),
      true,
    );
    expect(settings).toMatchObject({ disableComment: false, disableDuet: false, disableStitch: true });
  });

  it("keeps interactions off when the account disabled them", () => {
    const settings = buildTikTokSettings(values({ tiktokAllowComment: true }), info({ commentDisabled: true }), false);
    expect(settings.disableComment).toBe(true);
  });

  it("sends the disclosure toggles only while disclosure is on", () => {
    expect(
      buildTikTokSettings(values({ tiktokDisclose: false, tiktokBrandedContent: true }), info(), true)
        .brandContentToggle,
    ).toBe(false);
    expect(
      buildTikTokSettings(values({ tiktokDisclose: true, tiktokBrandedContent: true }), info(), true)
        .brandContentToggle,
    ).toBe(true);
  });

  it("sends the AI label for videos and the music option for photos", () => {
    const video = buildTikTokSettings(values({ tiktokAiGenerated: true }), info(), true);
    expect(video.videoMadeWithAi).toBe(true);
    expect(video.autoAddMusic).toBeUndefined();
    const photo = buildTikTokSettings(values({ tiktokAutoAddMusic: true }), info(), false);
    expect(photo.autoAddMusic).toBe(true);
    expect(photo.videoMadeWithAi).toBeUndefined();
  });
});

describe("disclosure copy", () => {
  it("labels branded content as a paid partnership, which wins over your brand", () => {
    expect(
      disclosureNotice(values({ tiktokDisclose: true, tiktokYourBrand: true, tiktokBrandedContent: true })),
    ).toContain("Paid partnership");
    expect(disclosureNotice(values({ tiktokDisclose: true, tiktokYourBrand: true }))).toContain("Promotional content");
    expect(disclosureNotice(values())).toBeUndefined();
  });

  it("adds the Branded Content Policy to the consent only for branded content", () => {
    expect(consentText(values())).not.toContain("Branded Content Policy");
    expect(consentText(values({ tiktokDisclose: true, tiktokBrandedContent: true }))).toContain(
      "Branded Content Policy",
    );
  });
});
