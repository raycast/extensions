import { CAP_622K_PRIVATE_FEE_TIERS, CR_NO_MAX_ISSUED, UBI_EFFECTIVE_DATE } from "./constants";
import {
  classifyW8BenEBrn,
  extractIsoDate,
  formatCompanyTypeDisplay,
  formatCrNoDisplay,
  formatHkd,
  getCompanyAgeYears,
  isNonHkCompanyType,
  isPrivateCompanyType,
  pickOfficialChineseName,
  pluralize,
  sanitizeStatutoryCrNo,
} from "./normalizer";
import type { AnnualReturnInspectResponse, CompanyDetailProfile, DisplayLang, VerifiedFilingItem } from "./types";

function formatFormerNameLine(
  item: string | { name_en?: string; name_zh?: string; name?: string; effected_at?: string },
): string {
  if (typeof item === "string") {
    return item.trim();
  }
  const parts = [item.name_en, item.name_zh, item.name].map((v) => String(v || "").trim()).filter(Boolean);
  const label = parts.join(" / ");
  const dt = extractIsoDate(item.effected_at);
  return dt ? `${label} (${dt})` : label;
}

function formatFilingRow(filing: VerifiedFilingItem): string {
  const code = filing.form_code || "Filing";
  const date = extractIsoDate(filing.filing_date) || "Date unavailable";
  const title = filing.title || filing.document_title || filing.title_zh || "Official Filing";
  let copyCol = "—";
  if (
    filing.stripe_fee_hkd !== undefined &&
    filing.stripe_fee_hkd !== null &&
    String(filing.stripe_fee_hkd).trim() !== ""
  ) {
    const feeNum = Number(filing.stripe_fee_hkd);
    if (Number.isFinite(feeNum) && feeNum > 0) {
      copyCol = formatHkd(feeNum);
    }
  } else if (typeof filing.page_count === "number") {
    copyCol = pluralize(filing.page_count, "page", "pages");
  }
  return `| \`${code}\` | ${title} | ${date} | ${copyCol} |`;
}

export function buildCompanyDetailMarkdown(company: CompanyDetailProfile, lang: DisplayLang): string {
  const nameEn = String(company.name_en || "").trim();
  const nameZh = pickOfficialChineseName(company, lang);
  const heading = nameEn || nameZh || "Hong Kong Company Profile";
  const incDate = extractIsoDate(company.incorporation_date);
  const sanitizedCr = sanitizeStatutoryCrNo(company.cr_no, incDate, company.brn || company.br_no);
  const brnInfo = classifyW8BenEBrn(company);
  const filings = company.official_filings_summary;
  const recentFilings = filings?.recent_5_filings || filings?.recent_filings || [];

  const lines: string[] = [`# ${heading}`];
  if (nameZh && nameZh !== heading) {
    lines.push(`**Official Chinese Name:** ${nameZh}`);
  }
  lines.push("");

  lines.push("## Statutory Identifiers");
  lines.push(
    `- **8-Digit BRN / UBI:** ${brnInfo.usableAsForeignTin ? `\`${brnInfo.value}\` *(W-8BEN-E Foreign TIN)*` : brnInfo.label}`,
  );
  lines.push(
    `- **Legacy CR No.:** ${sanitizedCr ? `\`${sanitizedCr}\`` : formatCrNoDisplay(company.cr_no, incDate, company.brn || company.br_no)}`,
  );
  if (company.registered_address) {
    lines.push(`- **Registered Office:** ${company.registered_address}`);
  }
  if (company.governing_law) {
    lines.push(`- **Governing Law:** ${company.governing_law}`);
  }
  lines.push("");

  if (company.former_names && company.former_names.length > 0) {
    lines.push("## Former Names");
    for (const fn of company.former_names.slice(0, 5)) {
      const formatted = formatFormerNameLine(fn);
      if (formatted) {
        lines.push(`- ${formatted}`);
      }
    }
    lines.push("");
  }

  lines.push("## Companies Registry (ICRIS) Filing Index");
  const totalDocs = filings?.total_verified_documents ?? 0;
  if (recentFilings.length > 0) {
    lines.push(
      `Showing ${pluralize(recentFilings.length, "recent verified filing", "recent verified filings")} (${pluralize(totalDocs, "indexed record", "indexed records")} total):`,
    );
    lines.push("");
    lines.push("| Form | Document | Filing Date | Official Copy |");
    lines.push("| :--- | :--- | :--- | :--- |");
    for (const filing of recentFilings) {
      lines.push(formatFilingRow(filing));
    }
  } else {
    lines.push(
      "No synced ICRIS filing records are currently returned for this entity. Visit the dossier on 86hc.com to request manual Companies Registry verification.",
    );
  }
  lines.push("");
  lines.push(
    `> **Identifier Note:** Legacy 7-digit CR No. ceased issuing at \`${CR_NO_MAX_ISSUED}\` on \`2023-12-26\`. Entities incorporated from \`${UBI_EFFECTIVE_DATE}\` onward carry an 8-digit BRN / UBI only.`,
  );

  return lines.join("\n");
}

export function buildCompanySummaryText(company: CompanyDetailProfile, lang: DisplayLang): string {
  const nameEn = String(company.name_en || "").trim();
  const nameZh = pickOfficialChineseName(company, lang);
  const incDate = extractIsoDate(company.incorporation_date);
  const brnInfo = classifyW8BenEBrn(company);
  const crDisplay = formatCrNoDisplay(company.cr_no, incDate, company.brn || company.br_no);
  const dossierUrl = company.company_url_en || company.company_url || "";

  return [
    `Legal English Name: ${nameEn || "—"}`,
    `Official Chinese Name: ${nameZh || "—"}`,
    `Status: ${company.status || "—"}`,
    `8-Digit BRN/UBI (W-8BEN-E TIN): ${brnInfo.usableAsForeignTin ? brnInfo.value : brnInfo.label}`,
    `Legacy CR No.: ${crDisplay}`,
    `Incorporation Date: ${incDate || "—"}`,
    `Annual Return Anniversary: ${company.annual_return_mm_dd || "—"}`,
    company.registered_address ? `Registered Office: ${company.registered_address}` : "",
    dossierUrl ? `Dossier: ${dossierUrl}` : "",
    "Source: 86hc.com",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildW8BenEMarkdown(company: CompanyDetailProfile, lang: DisplayLang): string {
  const nameEn = String(company.name_en || "").trim();
  const nameZh = pickOfficialChineseName(company, lang);
  const incDate = extractIsoDate(company.incorporation_date);
  const brnInfo = classifyW8BenEBrn(company);
  const crDisplay = formatCrNoDisplay(company.cr_no, incDate, company.brn || company.br_no);
  const ageYears = getCompanyAgeYears(incDate);
  const latestNar1 = company.official_filings_summary?.latest_annual_return;
  const incorpDoc = company.official_filings_summary?.incorporation_document;

  const lines: string[] = [
    "# IRS Form W-8BEN-E Verification",
    `**Entity:** ${nameEn || nameZh || "Hong Kong Entity"}`,
    nameZh && nameZh !== nameEn ? `**Official Chinese Name:** ${nameZh}` : "",
    "",
    "## Part I, Line 9b — Foreign TIN",
    brnInfo.usableAsForeignTin ? `### \`${brnInfo.value}\`  (8-Digit BRN / UBI)` : `### ${brnInfo.label}`,
    brnInfo.explanation,
    "",
    "| Field | Value | W-8BEN-E Guidance |",
    "| :--- | :--- | :--- |",
    `| **8-Digit BRN / UBI** | ${brnInfo.value ? `\`${brnInfo.value}\`` : "—"} | ${brnInfo.usableAsForeignTin ? "Official Foreign TIN (Cap. 310)" : "Verify before filing"} |`,
    `| **Legacy CR No.** | ${crDisplay} | Never enter as Foreign TIN |`,
    `| **Incorporation Date** | ${incDate || "—"} | ${incDate && incDate >= UBI_EFFECTIVE_DATE ? "Post-UBI entity" : "Pre-UBI or legacy record"} |`,
    `| **Statutory Status** | ${company.status || "—"} | Confirm active status prior to payment |`,
    "",
    "## Supporting UBO & Registry Checklist (FinCEN CDD)",
  ];

  if (ageYears !== null && ageYears < 1) {
    lines.push(
      "- Entity is under 1 year old: request **Incorporation Form (`Form NNC1`)** plus any subsequent **`Form ND2A`** (director/secretary changes) and a current **Business Registration Certificate (`BRC`)**.",
    );
    if (incorpDoc?.filing_date) {
      lines.push(
        `- Synced \`${incorpDoc.form_code || "NNC1"}\` record found (filing date: \`${extractIsoDate(incorpDoc.filing_date)}\`).`,
      );
    }
  } else {
    lines.push(
      "- Request the latest **Annual Return (`Form NAR1`)** for current directors, company secretary, issued share capital, and shareholders, alongside a current **Business Registration Certificate (`BRC`)**.",
    );
    if (latestNar1?.filing_date) {
      lines.push(
        `- Synced \`${latestNar1.form_code || "NAR1"}\` record found (filing date: \`${extractIsoDate(latestNar1.filing_date)}\`).`,
      );
    } else {
      lines.push(
        "- No synced `Form NAR1` date is currently returned by the public index; confirm directly on 86hc.com before relying on it.",
      );
    }
  }

  lines.push("");
  lines.push(
    `> **Compliance Note:** Under Hong Kong's Unique Business Identifier (UBI) regime effective \`${UBI_EFFECTIVE_DATE}\`, the legacy 7-digit CR No. ceased issuing at \`${CR_NO_MAX_ISSUED}\`. Informational lookup only — not US tax or legal advice.`,
  );

  return lines.filter((line) => line !== undefined).join("\n");
}

export function buildW8BenESummaryText(company: CompanyDetailProfile, lang: DisplayLang): string {
  const nameEn = String(company.name_en || "").trim();
  const nameZh = pickOfficialChineseName(company, lang);
  const incDate = extractIsoDate(company.incorporation_date);
  const brnInfo = classifyW8BenEBrn(company);
  const crDisplay = formatCrNoDisplay(company.cr_no, incDate, company.brn || company.br_no);

  return [
    "IRS Form W-8BEN-E Foreign TIN Check",
    `Entity: ${nameEn || "—"}`,
    nameZh ? `Official Chinese Name: ${nameZh}` : "",
    `Status: ${company.status || "—"}`,
    `Foreign TIN (Line 9b — 8-Digit BRN/UBI): ${brnInfo.usableAsForeignTin ? brnInfo.value : brnInfo.label}`,
    `Legacy CR No. (do not use as TIN): ${crDisplay}`,
    company.company_url_en ? `Dossier: ${company.company_url_en}` : "",
    "Source: 86hc.com",
  ]
    .filter(Boolean)
    .join("\n");
}

function normalizeAnnualReturnStatusText(comp: NonNullable<AnnualReturnInspectResponse["company"]>): string {
  if (comp.is_dissolved) {
    return "Dissolved";
  }
  const raw = String(comp.status || "").trim();
  if (!raw) {
    return "Unknown";
  }
  if (raw === "仍注册" || raw === "仍註冊" || raw.toLowerCase() === "live") {
    return "Live";
  }
  return raw;
}

function formatAnnualReturnCycleStatus(
  comp: NonNullable<AnnualReturnInspectResponse["company"]>,
  sched: NonNullable<AnnualReturnInspectResponse["compliance_schedule"]>,
): string {
  if (comp.is_dissolved) {
    return "Dissolved (N/A)";
  }
  if (sched.is_current_cycle_filed) {
    const filedDate = extractIsoDate(sched.latest_ar_date);
    return filedDate ? `Filed (\`${filedDate}\`)` : "Filed";
  }
  if ((sched.overdue_days ?? 0) > 0) {
    return `${pluralize(sched.overdue_days ?? 0, "day", "days")} past statutory 42-day deadline`;
  }
  const tierLabel = String(sched.tier_label || "").trim();
  return tierLabel || "Unknown";
}

export function buildAnnualReturnMarkdown(data: AnnualReturnInspectResponse): string {
  const comp = data.company || {};
  const sched = data.compliance_schedule || {};
  const fees = data.gov_fees || {};
  const incDate = extractIsoDate(comp.incorp_date);
  const sanitizedCr = sanitizeStatutoryCrNo(comp.cr_no, incDate, comp.br_no);
  const nameEn = String(comp.name_en || "").trim();
  const nameZh = String(comp.name_zh || "").trim();
  const heading = nameEn || nameZh || "Annual Return Compliance Check";
  const statusDisplay = normalizeAnnualReturnStatusText(comp);
  const companyTypeDisplay = formatCompanyTypeDisplay(comp.company_type);
  const annualReturnForm = isNonHkCompanyType(comp.company_type, comp.cr_no) ? "Form NN3" : "Form NAR1";
  const brnDisplay = comp.br_no
    ? comp.brn_masked || comp.br_no.includes("*")
      ? `\`${comp.br_no}\` *(masked)*`
      : `\`${comp.br_no}\``
    : "Not recorded";

  const lines: string[] = [`# ${heading}`];
  if (nameZh && nameZh !== heading) {
    lines.push(`**Official Chinese Name:** ${nameZh}`);
  }
  lines.push("");

  if (comp.is_dissolved) {
    lines.push(
      `> **Statutory Status: Dissolved** — Annual Return (\`${annualReturnForm}\`) delivery obligations no longer apply to dissolved companies.`,
    );
    lines.push("");
  }

  lines.push("## Current Filing Cycle");
  lines.push(`- **Statutory Status:** ${statusDisplay}`);
  if (companyTypeDisplay) {
    lines.push(`- **Entity Type:** ${companyTypeDisplay}`);
  }
  lines.push(
    `- **Legacy CR No.:** ${sanitizedCr ? `\`${sanitizedCr}\`` : formatCrNoDisplay(comp.cr_no, incDate, comp.br_no)}`,
  );
  lines.push(`- **8-Digit BRN / UBI:** ${brnDisplay}`);
  lines.push(`- **Anniversary Date:** ${sched.anniversary_date || "—"}`);
  lines.push(`- **42-Day ${annualReturnForm} Deadline:** ${sched.cr_deadline || "—"}`);
  if (sched.brc_deadline) {
    lines.push(`- **BRC Renewal Date:** ${sched.brc_deadline}`);
  }
  lines.push(`- **Current Cycle Status:** ${formatAnnualReturnCycleStatus(comp, sched)}`);
  lines.push(
    `- **Archive Verification:** ${sched.archive_summary_text || (sched.has_synced_archive ? "Synced ICRIS index record" : "Pending ICRIS sync — verify latest filing receipt before paying late fees")}`,
  );
  lines.push("");

  lines.push("## Government Fees Breakdown (HKD)");
  lines.push("| Fee Item | Amount |");
  lines.push("| :--- | :--- |");
  lines.push(`| Companies Registry \`${annualReturnForm}\` Registration Fee | ${formatHkd(fees.cr_gov_fee)} |`);
  lines.push(
    `| IRD Business Registration Fee (${fees.brc_period_label || "1-year"}) | ${formatHkd(fees.brc_reg_fee)} |`,
  );
  lines.push(`| Protection of Wages on Insolvency Fund Levy | ${formatHkd(fees.brc_levy_fee)} |`);
  if ((fees.brc_penalty_fee ?? 0) > 0) {
    lines.push(`| IRD Late Renewal Penalty | ${formatHkd(fees.brc_penalty_fee)} |`);
  }
  lines.push(`| **Total Statutory Government Fees** | **${formatHkd(fees.gov_fee_total)}** |`);
  lines.push("");

  if (isPrivateCompanyType(comp.company_type, comp.cr_no)) {
    lines.push("## Cap. 622K Private Company Form NAR1 Fee Schedule");
    lines.push("| Delivery Timing | Fee (HKD) | Classification |");
    lines.push("| :--- | :--- | :--- |");
    for (const tier of CAP_622K_PRIVATE_FEE_TIERS) {
      lines.push(`| ${tier.period} | ${formatHkd(tier.privateCompanyHkd)} | ${tier.note} |`);
    }
    lines.push("");
    lines.push(
      "> **Statutory Distinction:** Under the Companies (Fees) Regulation (Cap. 622K), late delivery of `Form NAR1` incurs a **higher registration fee** (`HK$ 870–3,480`). Separately, under **Cap. 622 s.662(6)**, failure to deliver may lead to prosecution and a court **statutory fine** (up to Level 5, `HK$ 50,000`, plus a daily default fine of `HK$ 1,000`).",
    );
  } else if (companyTypeDisplay) {
    lines.push(
      `> **Entity Type Note:** This entity is recorded as **${companyTypeDisplay}**. Annual return forms and Companies Registry fee schedules differ from local private companies limited by shares (for example, Registered Non-Hong Kong Companies deliver \`Form NN3\` under Cap. 622 Part 16). Confirm applicable requirements with the Companies Registry.`,
    );
  }

  return lines.join("\n");
}

export function buildAnnualReturnSummaryText(data: AnnualReturnInspectResponse): string {
  const comp = data.company || {};
  const sched = data.compliance_schedule || {};
  const fees = data.gov_fees || {};
  const incDate = extractIsoDate(comp.incorp_date);
  const crDisplay = formatCrNoDisplay(comp.cr_no, incDate, comp.br_no);
  const statusDisplay = normalizeAnnualReturnStatusText(comp);
  const companyTypeDisplay = formatCompanyTypeDisplay(comp.company_type);
  const annualReturnForm = isNonHkCompanyType(comp.company_type, comp.cr_no) ? "Form NN3" : "Form NAR1";
  const brnSummary = comp.br_no
    ? comp.brn_masked || comp.br_no.includes("*")
      ? `${comp.br_no} (masked)`
      : comp.br_no
    : "—";
  const cycleSummary = comp.is_dissolved
    ? "Dissolved (N/A)"
    : sched.is_current_cycle_filed
      ? `Filed (${extractIsoDate(sched.latest_ar_date) || "recorded"})`
      : (sched.overdue_days ?? 0) > 0
        ? `${pluralize(sched.overdue_days ?? 0, "day", "days")} past statutory 42-day deadline`
        : String(sched.tier_label || "").trim() || "Unknown";

  return [
    `${annualReturnForm} Compliance Summary`,
    `Entity: ${comp.name_en || comp.name_zh || "—"}`,
    companyTypeDisplay ? `Entity Type: ${companyTypeDisplay}` : "",
    `Status: ${statusDisplay}`,
    `8-Digit BRN/UBI: ${brnSummary}`,
    `Legacy CR No.: ${crDisplay}`,
    `Anniversary Date: ${sched.anniversary_date || "—"}`,
    `42-Day ${annualReturnForm} Deadline: ${sched.cr_deadline || "—"}`,
    `Cycle Status: ${cycleSummary}`,
    `CR ${annualReturnForm} Fee: ${formatHkd(fees.cr_gov_fee)}`,
    `IRD BRC Fee & Levy: ${formatHkd(fees.brc_gov_fee)}`,
    `Total Government Fees: ${formatHkd(fees.gov_fee_total)}`,
    comp.company_url ? `Dossier: ${comp.company_url}` : "",
    "Source: 86hc.com",
  ]
    .filter(Boolean)
    .join("\n");
}
