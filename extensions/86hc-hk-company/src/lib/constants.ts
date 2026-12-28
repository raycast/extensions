export const API_BASE = "https://www.86hc.com/wp-json/hkquery/v1/mcp";
export const CLIENT_HEADER = "raycast-extension/1.0.0";
export const REQUEST_TIMEOUT_MS = 15000;

/**
 * Legacy 7-digit Companies Registry Number (CR No.) ceased issuing on 2023-12-26 at 3352767.
 * From 2023-12-27 onward, the 8-digit BRN serves as the Unique Business Identifier (UBI).
 */
export const CR_NO_MAX_ISSUED = 3352767;
export const UBI_EFFECTIVE_DATE = "2023-12-27";

export const FREE_API_KEY_URL = "https://www.86hc.com/en/user?tab=mcp#mcp";
export const DUE_DILIGENCE_HUB_URL = "https://www.86hc.com/en/due-diligence";
export const ANNUAL_RETURN_HUB_URL = "https://www.86hc.com/en/company-annual-return";
export const SUPPORT_URL = "https://www.86hc.com/en/about";

export interface FeeTierRow {
  period: string;
  privateCompanyHkd: number;
  note: string;
}

/**
 * Statutory Higher Registration Fee scale under Companies (Fees) Regulation (Cap. 622K), Schedule 1, Part 1
 * for local private companies limited by shares delivering Form NAR1.
 */
export const CAP_622K_PRIVATE_FEE_TIERS: readonly FeeTierRow[] = [
  { period: "Within 42 days after anniversary", privateCompanyHkd: 105, note: "Standard fee" },
  { period: "More than 42 days to 3 months", privateCompanyHkd: 870, note: "Higher registration fee (Tier 1)" },
  { period: "More than 3 months to 6 months", privateCompanyHkd: 1740, note: "Higher registration fee (Tier 2)" },
  { period: "More than 6 months to 9 months", privateCompanyHkd: 2610, note: "Higher registration fee (Tier 3)" },
  {
    period: "More than 9 months after anniversary",
    privateCompanyHkd: 3480,
    note: "Higher registration fee (Tier 4)",
  },
];
