import type { TikTokCreatorInfoResponse, TikTokPlatformSpecificSettings } from "@publishq/sdk";

export type TikTokPrivacyLevel = TikTokPlatformSpecificSettings["privacyLevel"];

export const TIKTOK_PRIVACY_LABELS: Record<TikTokPrivacyLevel, string> = {
  PUBLIC_TO_EVERYONE: "Everyone",
  FOLLOWER_OF_CREATOR: "Followers",
  MUTUAL_FOLLOW_FRIENDS: "Friends",
  SELF_ONLY: "Only me",
};

export const TIKTOK_MUSIC_USAGE_URL = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
export const TIKTOK_BRANDED_CONTENT_URL = "https://www.tiktok.com/legal/page/global/bc-policy/en";

/** TikTok's Direct Post rules forbid preselecting privacy or interactions, so everything starts empty. */
export interface TikTokFormValues {
  tiktokPrivacy: string;
  tiktokAllowComment: boolean;
  tiktokAllowDuet: boolean;
  tiktokAllowStitch: boolean;
  tiktokDisclose: boolean;
  tiktokYourBrand: boolean;
  tiktokBrandedContent: boolean;
  tiktokAiGenerated: boolean;
  tiktokAutoAddMusic: boolean;
}

export const EMPTY_TIKTOK_VALUES: TikTokFormValues = {
  tiktokPrivacy: "",
  tiktokAllowComment: false,
  tiktokAllowDuet: false,
  tiktokAllowStitch: false,
  tiktokDisclose: false,
  tiktokYourBrand: false,
  tiktokBrandedContent: false,
  tiktokAiGenerated: false,
  tiktokAutoAddMusic: false,
};

export type TikTokCreatorInfo = Omit<TikTokCreatorInfoResponse, "maxVideoPostDurationSec">;

/** One set of options for every selected TikTok account: only what all of them allow. */
export function mergeCreatorInfo(infos: TikTokCreatorInfoResponse[]): TikTokCreatorInfo | undefined {
  if (infos.length === 0) return undefined;
  const [first, ...rest] = infos;
  return {
    privacyLevelOptions: first.privacyLevelOptions.filter((option) =>
      rest.every((info) => info.privacyLevelOptions.includes(option)),
    ),
    commentDisabled: infos.some((info) => info.commentDisabled),
    duetDisabled: infos.some((info) => info.duetDisabled),
    stitchDisabled: infos.some((info) => info.stitchDisabled),
  };
}

export function privacyLabel(option: string): string {
  return TIKTOK_PRIVACY_LABELS[option as TikTokPrivacyLevel] ?? option;
}

export function validateTikTok(
  values: TikTokFormValues,
  creatorInfo: TikTokCreatorInfo | undefined,
): Partial<Record<keyof TikTokFormValues, string>> {
  const errors: Partial<Record<keyof TikTokFormValues, string>> = {};
  if (!values.tiktokPrivacy) {
    errors.tiktokPrivacy = "Choose who can view this post";
  } else if (creatorInfo && !creatorInfo.privacyLevelOptions.includes(values.tiktokPrivacy)) {
    errors.tiktokPrivacy = "This account does not allow that privacy level";
  }
  if (values.tiktokDisclose && !values.tiktokYourBrand && !values.tiktokBrandedContent) {
    errors.tiktokDisclose = "Indicate if your content promotes yourself, a third party, or both";
  }
  if (values.tiktokDisclose && values.tiktokBrandedContent && values.tiktokPrivacy === "SELF_ONLY") {
    errors.tiktokBrandedContent = "Branded content visibility cannot be set to private";
  }
  return errors;
}

export function buildTikTokSettings(
  values: TikTokFormValues,
  creatorInfo: TikTokCreatorInfo | undefined,
  isVideo: boolean,
): TikTokPlatformSpecificSettings {
  const settings: TikTokPlatformSpecificSettings = {
    privacyLevel: values.tiktokPrivacy as TikTokPrivacyLevel,
    disableComment: Boolean(creatorInfo?.commentDisabled) || !values.tiktokAllowComment,
    disableDuet: Boolean(creatorInfo?.duetDisabled) || !values.tiktokAllowDuet,
    disableStitch: Boolean(creatorInfo?.stitchDisabled) || !values.tiktokAllowStitch,
    brandOrganicToggle: values.tiktokDisclose && values.tiktokYourBrand,
    brandContentToggle: values.tiktokDisclose && values.tiktokBrandedContent,
  };
  if (isVideo) {
    settings.videoMadeWithAi = values.tiktokAiGenerated;
  } else {
    settings.autoAddMusic = values.tiktokAutoAddMusic;
  }
  return settings;
}

export function disclosureNotice(values: TikTokFormValues): string | undefined {
  if (!values.tiktokDisclose) return undefined;
  if (values.tiktokBrandedContent)
    return "Your post will be labeled as 'Paid partnership'. This cannot be changed once posted.";
  if (values.tiktokYourBrand)
    return "Your post will be labeled as 'Promotional content'. This cannot be changed once posted.";
  return undefined;
}

export function consentText(values: TikTokFormValues): string {
  const brandedPolicy = values.tiktokDisclose && values.tiktokBrandedContent;
  return brandedPolicy
    ? "By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation."
    : "By posting, you agree to TikTok's Music Usage Confirmation.";
}
