import { CR_NO_MAX_ISSUED, UBI_EFFECTIVE_DATE } from "./constants";
import type { CompanyDetailProfile, DisplayLang } from "./types";

const BRC_FULL_RE = /^(\d{8})-\d{3}(?:-\d{2}-\d{2}-[\dA-Za-z])?$/;
const USCC_RE = /^[0-9A-HJ-NPQRTUWXY]{2}\d{6}[0-9A-HJ-NPQRTUWXY]{10}$/i;
const ISO_DATE_RE = /^(\d{4}-\d{2}-\d{2})/;
const DIGITS_ONLY_ID_RE = /^\d{2,}$/;
const BRN_PREFIXED_RE = /^brn-(\d{8})$/i;
const C_SURROGATE_RE = /^(?:brn-)?(c\d{5,7})$/i;
const LETTER_PREFIXED_CR_RE = /^((?:F|NF|LP|LF|LPF|OF|OFC))(\d+)$/i;
const EREF_PREFIX_RE = /^eref_/i;
const EREF_TOKEN_RE = /^eref_[a-z0-9_]+$/i;
const VERIFIED_BRN_STATUSES = new Set(["registered_8_digit_brn"]);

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
  "verified_8_digit" | "statutory_exempt" | "unregistered_surrogate" | "masked" | "unverified" | "not_recorded";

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
  const status = String(company.brn_status || "")
    .trim()
    .toLowerCase();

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
  if (/^\d{8}$/.test(raw) && VERIFIED_BRN_STATUSES.has(status)) {
    return {
      kind: "verified_8_digit",
      value: raw,
      label: "8-Digit BRN/UBI (Foreign TIN)",
      usableAsForeignTin: true,
      explanation:
        "Enter this 8-digit Hong Kong Business Registration Number (BRN / UBI) in IRS Form W-8BEN-E Part I, Line 9b (Foreign TIN). Do NOT use the legacy 7-digit CR No.",
    };
  }
  if (/^\d{8}$/.test(raw)) {
    return {
      kind: "unverified",
      value: raw,
      label: "Not Verified",
      usableAsForeignTin: false,
      explanation:
        "An 8-digit number was returned without a confirmed registered BRN status. Verify directly with the Hong Kong Inland Revenue Department (IRD) Business Registration Office or request the counterparty's current BRC before entering it on IRS Form W-8BEN-E.",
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

function matchesNumericCrNo(requestedDigits: string, returnedCr: string): boolean {
  if (!/^\d{1,7}$/.test(requestedDigits) || !/^\d{1,7}$/.test(returnedCr)) {
    return false;
  }
  const reqTrimmed = requestedDigits.replace(/^0+/, "");
  const retTrimmed = returnedCr.replace(/^0+/, "");
  return reqTrimmed !== "" && retTrimmed !== "" && reqTrimmed === retTrimmed;
}

function matchesLetterPrefixedCrNo(requested: string, returnedCr: string): boolean {
  const reqMatch = requested.match(LETTER_PREFIXED_CR_RE);
  const retMatch = returnedCr.match(LETTER_PREFIXED_CR_RE);
  if (!reqMatch || !retMatch) {
    return false;
  }
  if (reqMatch[1].toUpperCase() !== retMatch[1].toUpperCase()) {
    return false;
  }
  const reqDigits = reqMatch[2].replace(/^0+/, "");
  const retDigits = retMatch[2].replace(/^0+/, "");
  return reqDigits !== "" && retDigits !== "" && reqDigits === retDigits;
}

export function looksLikeExactIdentifier(raw: string): boolean {
  const normalized = normalizeCompanyInput(raw);
  const compact = normalized.query.replace(/\s+/g, "");
  if (!compact) {
    return false;
  }
  return (
    EREF_PREFIX_RE.test(compact) ||
    normalized.looksLikeBrn ||
    normalized.looksLikeLegacyCr ||
    DIGITS_ONLY_ID_RE.test(compact) ||
    BRN_PREFIXED_RE.test(compact) ||
    C_SURROGATE_RE.test(compact) ||
    LETTER_PREFIXED_CR_RE.test(compact)
  );
}

export type IdentifierMatchableCompany = {
  brn?: string | null;
  br_no?: string | null;
  brn_masked?: boolean;
  cr_no?: string | null;
  entity_ref?: string | null;
};

export type NameMatchableCompany = {
  name_en?: string | null;
  name_zh?: string | null;
  name_zh_tc?: string | null;
  name_zh_sc?: string | null;
};

export function normalizeComparableCompanyName(raw?: string | null): string {
  return String(raw ?? "")
    .trim()
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function matchesCompanyName(company: NameMatchableCompany, rawName: string): boolean {
  const target = normalizeComparableCompanyName(normalizeCompanyInput(rawName).query);
  if (!target) {
    return false;
  }
  return [company.name_en, company.name_zh_tc, company.name_zh_sc, company.name_zh].some((candidate) => {
    const normalizedCandidate = normalizeComparableCompanyName(candidate);
    return normalizedCandidate.length > 0 && normalizedCandidate === target;
  });
}

export function findUniqueExactNameCandidate<T extends NameMatchableCompany>(
  candidates: T[],
  rawName: string,
  totalMatched?: number,
  requestedLimit?: number,
): T | null {
  const hasKnownTotal = typeof totalMatched === "number" && Number.isFinite(totalMatched);
  if (hasKnownTotal) {
    if (totalMatched > candidates.length) {
      return null;
    }
  } else if (typeof requestedLimit === "number" && requestedLimit > 0 && candidates.length >= requestedLimit) {
    return null;
  }
  const exactCandidates = candidates.filter((item) => matchesCompanyName(item, rawName));
  return exactCandidates.length === 1 ? exactCandidates[0] : null;
}

export function matchesExactIdentifier(company: IdentifierMatchableCompany, rawIdentifier: string): boolean {
  const normalized = normalizeCompanyInput(rawIdentifier);
  const compact = normalized.query.replace(/\s+/g, "");
  if (!compact) {
    return false;
  }

  if (EREF_PREFIX_RE.test(compact)) {
    if (!EREF_TOKEN_RE.test(compact)) {
      return false;
    }
    const returnedRef = String(company.entity_ref ?? "").trim();
    return returnedRef.length > 0 && returnedRef.toLowerCase() === compact.toLowerCase();
  }

  const returnedBrns = [company.brn, company.br_no]
    .map((v) => String(v ?? "").replace(/\s+/g, ""))
    .filter((v) => v.length > 0 && !company.brn_masked && !v.includes("*"));
  const returnedCr = String(company.cr_no ?? "").replace(/\s+/g, "");

  const brnPrefixed = compact.match(BRN_PREFIXED_RE);
  if (brnPrefixed || /^\d{8}$/.test(compact)) {
    const targetBrn = brnPrefixed ? brnPrefixed[1] : compact;
    return returnedBrns.some((b) => b === targetBrn);
  }

  const cSurrogate = compact.match(C_SURROGATE_RE);
  if (cSurrogate) {
    const targetCode = cSurrogate[1].toUpperCase();
    const targetCrDigits = targetCode.slice(1);
    return returnedBrns.some((b) => b.toUpperCase() === targetCode) || matchesNumericCrNo(targetCrDigits, returnedCr);
  }

  if (LETTER_PREFIXED_CR_RE.test(compact)) {
    return matchesLetterPrefixedCrNo(compact, returnedCr);
  }

  if (/^\d+$/.test(compact)) {
    return matchesNumericCrNo(compact, returnedCr);
  }

  return false;
}

export function findMatchingCompany(
  companies: CompanyDetailProfile[] | undefined,
  rawIdentifier: string,
): CompanyDetailProfile | null {
  if (!companies || companies.length === 0) {
    return null;
  }
  if (looksLikeExactIdentifier(rawIdentifier)) {
    return companies.find((c) => matchesExactIdentifier(c, rawIdentifier)) ?? null;
  }
  const nameMatches = companies.filter((c) => matchesCompanyName(c, rawIdentifier));
  return nameMatches.length === 1 ? nameMatches[0] : null;
}

export function formatCompanyTypeDisplay(companyType?: string | null): string {
  const raw = String(companyType ?? "").trim();
  if (!raw) {
    return "";
  }
  if (/非香港/u.test(raw)) {
    return "Registered Non-Hong Kong Company";
  }
  if (/擔保|担保/u.test(raw)) {
    return "Company limited by guarantee";
  }
  if (/公眾無限|公众无限/u.test(raw)) {
    return "Public unlimited company";
  }
  if (/私人無限|私人无限/u.test(raw)) {
    return "Private unlimited company";
  }
  if (/無限|无限/u.test(raw)) {
    return "Unlimited company";
  }
  if (/公眾|公众/u.test(raw)) {
    return "Public company limited by shares";
  }
  if (/私人股份有限公司/u.test(raw)) {
    return "Private company limited by shares";
  }
  return raw;
}

export function isNonHkCompanyType(companyType?: string | null, crNo?: string | null): boolean {
  const cleanCr = String(crNo ?? "").trim();
  if (/^F\d+$/i.test(cleanCr)) {
    return true;
  }
  const raw = String(companyType ?? "").trim();
  return /(?:非香港|non[-\s]?hong\s*kong|part\s*16)/i.test(raw);
}

export function isPrivateCompanyType(companyType?: string | null, crNo?: string | null): boolean {
  if (isNonHkCompanyType(companyType, crNo)) {
    return false;
  }
  const raw = String(companyType ?? "").trim();
  if (!raw) {
    return false;
  }
  if (/(?:公眾|公众|public|擔保|担保|guarantee|無限|无限|unlimited)/i.test(raw)) {
    return false;
  }
  return /(?:private|私人)/i.test(raw);
}

export function pickOfficialChineseName(
  company: Pick<NameMatchableCompany, "name_zh" | "name_zh_tc" | "name_zh_sc">,
  lang: DisplayLang,
): string {
  // Layer A rule: preserve official Traditional Chinese name verbatim for EN & TC.
  if (lang === "sc") {
    return String(company.name_zh_sc || company.name_zh_tc || company.name_zh || "").trim();
  }
  return String(company.name_zh_tc || company.name_zh_sc || company.name_zh || "").trim();
}

export function formatHkd(amount?: number | string | null): string {
  if (amount === undefined || amount === null || (typeof amount === "string" && amount.trim() === "")) {
    return "—";
  }
  const num = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(num)) {
    return "—";
  }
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
