import { CR_NO_MAX_ISSUED, UBI_EFFECTIVE_DATE } from "./constants";
import type { CompanyDetailProfile, DisplayLang } from "./types";

const BRC_FULL_RE = /^(\d{8})-\d{3}(?:-\d{2}-\d{2}-[\dA-Za-z])?$/;
const USCC_RE = /^[0-9A-HJ-NPQRTUWXY]{2}\d{6}[0-9A-HJ-NPQRTUWXY]{10}$/i;
const ISO_DATE_RE = /^(\d{4}-\d{2}-\d{2})/;

export interface NormalizedInput {
  original: string;
  query: string;
  normalizedFromBrc: boolean;
  isMainlandUscc: boolean;
  looksLikeBrn: boolean;
  looksLikeLegacyCr: boolean;
}

export function normalizeLang(raw?: string): DisplayLang {
  const clean = String(raw || "en")
    .trim()
    .toLowerCase();
  if (clean === "tc" || clean === "sc" || clean === "en") {
    return clean;
  }
  return "en";
}

export function normalizeCompanyInput(raw: string): NormalizedInput {
  const original = String(raw ?? "").trim();
  if (!original) {
    return {
      original: "",
      query: "",
      normalizedFromBrc: false,
      isMainlandUscc: false,
      looksLikeBrn: false,
      looksLikeLegacyCr: false,
    };
  }

  const compact = original.replace(/\s+/g, "");
  const brcMatch = compact.match(BRC_FULL_RE);
  if (brcMatch) {
    return {
      original,
      query: brcMatch[1],
      normalizedFromBrc: true,
      isMainlandUscc: false,
      looksLikeBrn: true,
      looksLikeLegacyCr: false,
    };
  }

  if (USCC_RE.test(compact)) {
    return {
      original,
      query: compact.toUpperCase(),
      normalizedFromBrc: false,
      isMainlandUscc: true,
      looksLikeBrn: false,
      looksLikeLegacyCr: false,
    };
  }

  const looksLikeBrn = /^\d{8}$/.test(compact);
  const looksLikeLegacyCr =
    /^F\d{7}$/i.test(compact) ||
    (/^\d{1,7}$/.test(compact) && Number(compact) > 0 && Number(compact) <= CR_NO_MAX_ISSUED);

  return {
    original,
    query: original,
    normalizedFromBrc: false,
    isMainlandUscc: false,
    looksLikeBrn,
    looksLikeLegacyCr,
  };
}

export function extractIsoDate(raw?: string | null): string {
  const match = String(raw ?? "")
    .trim()
    .match(ISO_DATE_RE);
  return match ? match[1] : "";
}

/**
 * Enforces strict separation between legacy 7-digit CR No. (ceased at 3352767 on 2023-12-26)
 * and the 8-digit BRN/UBI introduced on 2023-12-27.
 */
export function sanitizeStatutoryCrNo(crNo?: string | null, incDate?: string | null, brn?: string | null): string {
  const cleanCr = String(crNo ?? "").trim();
  if (!cleanCr) {
    return "";
  }
  if (/^B\d{8}$/i.test(cleanCr) || /^CRN[0-9a-f]+$/i.test(cleanCr)) {
    return "";
  }
  if (/^F\d{7}$/i.test(cleanCr)) {
    return cleanCr.toUpperCase();
  }
  if (!/^\d+$/.test(cleanCr)) {
    return "";
  }

  const cleanBrn = String(brn ?? "").replace(/\D/g, "");
  if (cleanBrn.length === 8 && cleanCr === cleanBrn) {
    return "";
  }

  const isoInc = extractIsoDate(incDate);
  if (isoInc && isoInc >= UBI_EFFECTIVE_DATE) {
    return "";
  }
  if (cleanCr.length >= 8) {
    return "";
  }
  const numericCr = Number(cleanCr);
  if (!Number.isFinite(numericCr) || numericCr <= 0 || numericCr > CR_NO_MAX_ISSUED) {
    return "";
  }
  return cleanCr;
}

export function formatCrNoDisplay(crNo?: string | null, incDate?: string | null, brn?: string | null): string {
  const sanitized = sanitizeStatutoryCrNo(crNo, incDate, brn);
  if (sanitized) {
    return sanitized;
  }
  const isoInc = extractIsoDate(incDate);
  if (isoInc && isoInc >= UBI_EFFECTIVE_DATE) {
    return `Not issued (post-${UBI_EFFECTIVE_DATE} UBI regime)`;
  }
  return "Not recorded";
}

export type W8BenEBrnKind =
  "verified_8_digit" | "statutory_exempt" | "unregistered_surrogate" | "masked" | "not_recorded";

export interface W8BenEBrnClassification {
  kind: W8BenEBrnKind;
  value: string;
  label: string;
  usableAsForeignTin: boolean;
  explanation: string;
}

export function classifyW8BenEBrn(
  company: Pick<CompanyDetailProfile, "brn" | "br_no" | "brn_status" | "brn_masked">,
): W8BenEBrnClassification {
  const raw = String(company.brn || company.br_no || "").trim();
  const status = String(company.brn_status || "").trim();

  if (company.brn_masked || raw.includes("*")) {
    return {
      kind: "masked",
      value: raw || "Masked",
      label: "Partially Masked",
      usableAsForeignTin: false,
      explanation:
        "This record's 8-digit BRN/UBI is partially masked for the current request. Re-query with the full 8-digit BRN or an 86hc.com API key to verify it unmasked.",
    };
  }
  if (status === "statutory_exempt") {
    return {
      kind: "statutory_exempt",
      value: raw || "Exempt",
      label: "Exempt (Cap. 310 s.16)",
      usableAsForeignTin: false,
      explanation:
        "This entity is marked as exempt from Business Registration under Cap. 310 s.16. Confirm alternative tax identification with the counterparty before completing Form W-8BEN-E.",
    };
  }
  if (status === "unregistered_c_prefix_surrogate" || /^C\d+$/i.test(raw)) {
    return {
      kind: "unregistered_surrogate",
      value: raw || "Unregistered",
      label: "No Active BRN (C-Prefix Surrogate)",
      usableAsForeignTin: false,
      explanation:
        "A C-prefix code is an internal Companies Registry surrogate for entities without a recorded Business Registration Certificate (BRC). Do NOT enter it as a Foreign TIN on IRS Form W-8BEN-E.",
    };
  }
  if (/^\d{8}$/.test(raw)) {
    return {
      kind: "verified_8_digit",
      value: raw,
      label: "8-Digit BRN/UBI (Foreign TIN)",
      usableAsForeignTin: true,
      explanation:
        "Enter this 8-digit Hong Kong Business Registration Number (BRN / UBI) in IRS Form W-8BEN-E Part I, Line 9b (Foreign TIN). Do NOT use the legacy 7-digit CR No.",
    };
  }
  return {
    kind: "not_recorded",
    value: "",
    label: "Not Recorded",
    usableAsForeignTin: false,
    explanation:
      "No active 8-digit BRN/UBI is recorded in the current response. Verify directly with the Hong Kong Inland Revenue Department (IRD) Business Registration Office or request the counterparty's current BRC.",
  };
}

export function pickOfficialChineseName(
  company: Pick<CompanyDetailProfile, "name_zh_tc" | "name_zh_sc">,
  lang: DisplayLang,
): string {
  // Layer A rule: preserve official Traditional Chinese name verbatim for EN & TC.
  if (lang === "sc") {
    return String(company.name_zh_sc || company.name_zh_tc || "").trim();
  }
  return String(company.name_zh_tc || company.name_zh_sc || "").trim();
}

export function formatHkd(amount?: number | null): string {
  const num = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return `HK$ ${num.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`;
}

export function isDissolvedStatus(status?: string | null, statusCode?: string | null): boolean {
  const code = String(statusCode || "").toLowerCase();
  const text = String(status || "").toLowerCase();
  return code === "dissolved" || text.includes("dissolv") || text.includes("解散");
}

export function getCompanyAgeYears(incDate?: string | null, referenceIsoDate?: string): number | null {
  const incIso = extractIsoDate(incDate);
  if (!incIso) {
    return null;
  }
  const incMs = Date.parse(`${incIso}T00:00:00Z`);
  const refIso = extractIsoDate(referenceIsoDate) || new Date().toISOString().slice(0, 10);
  const refMs = Date.parse(`${refIso}T00:00:00Z`);
  if (!Number.isFinite(incMs) || !Number.isFinite(refMs) || refMs < incMs) {
    return null;
  }
  return (refMs - incMs) / (365.25 * 24 * 60 * 60 * 1000);
}
