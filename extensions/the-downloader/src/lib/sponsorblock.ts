// SponsorBlock: which community-marked parts of a YouTube video a download
// leaves out. One list for the preference, the Download form and yt-dlp.

export type SponsorCut = "none" | "sponsor" | "promo" | "extras";

/**
 * The choices, each one adding to the one before it. `categories` are
 * SponsorBlock's own names, as yt-dlp's --sponsorblock-remove takes them.
 * The titles are repeated in package.json for the preference.
 */
export const SPONSOR_CUTS: { value: SponsorCut; title: string; categories: string[] }[] = [
  { value: "none", title: "Keep Everything", categories: [] },
  { value: "sponsor", title: "Remove Sponsors", categories: ["sponsor"] },
  {
    value: "promo",
    title: "Remove Sponsors and Self-Promotion",
    categories: ["sponsor", "selfpromo", "interaction"],
  },
  {
    value: "extras",
    title: "Remove Sponsors, Self-Promotion, Intros and Outros",
    categories: ["sponsor", "selfpromo", "interaction", "intro", "outro", "preview"],
  },
];

/**
 * A stored or submitted value as one of the choices. `true` is the checkbox
 * this setting used to be; anything unknown removes nothing.
 */
export function parseSponsorCut(value: unknown): SponsorCut {
  if (value === true) return "sponsor";
  return SPONSOR_CUTS.find((cut) => cut.value === value)?.value ?? "none";
}

/** SponsorBlock's categories for a choice; none when nothing is removed. */
export function sponsorCategories(cut: SponsorCut | undefined): string[] {
  return SPONSOR_CUTS.find((c) => c.value === cut)?.categories ?? [];
}

/** The choice as its dropdown shows it. */
export function sponsorCutTitle(cut: SponsorCut): string {
  return SPONSOR_CUTS.find((c) => c.value === cut)?.title ?? SPONSOR_CUTS[0].title;
}
