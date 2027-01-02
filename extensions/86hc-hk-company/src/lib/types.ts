export type DisplayLang = "en" | "tc" | "sc";

export interface AccountQuota {
  auth_mode?: string;
  free_daily_limit?: number;
  remaining_free_today?: number;
  paid_credits_balance?: number;
  search_daily_limit?: number;
  remaining_searches_today?: number;
}

export interface SearchCompanyItem {
  entity_ref?: string;
  cr_no?: string;
  name_zh?: string;
  name_zh_tc?: string;
  name_zh_sc?: string;
  name_en?: string;
  status?: string;
  status_code?: string;
  inc_date?: string;
  company_type?: string;
  company_url?: string;
  company_url_en?: string;
  company_url_tc?: string;
  company_url_sc?: string;
  hint?: string;
}

export interface SearchResponse {
  success: boolean;
  lang?: string;
  query?: string;
  total_matched?: number;
  returned?: number;
  companies?: SearchCompanyItem[];
  account_quota?: AccountQuota;
  error?: string;
  message?: string;
}

export interface VerifiedFilingItem {
  barcode?: string;
  barcode_masked?: boolean;
  filing_ref?: string;
  form_code?: string;
  title?: string;
  title_zh?: string;
  document_title?: string;
  filing_date?: string;
  stripe_fee_hkd?: string | number;
  page_count?: number;
  price_hkd?: number;
}

export interface FormerNameItem {
  name_en?: string;
  name_zh?: string;
  name?: string;
  effected_at?: string;
}

export interface RecommendedActions {
  view_full_dossier_web?: string;
  view_full_dossier_web_en?: string;
  retrieve_directors_ubo_nar1?: string;
  litigation_winding_up_search?: string;
  corporate_credit_report_360?: string;
  annual_return_brc_renewal?: string;
  corporate_bank_onboarding?: string;
}

export interface CompanyDetailProfile {
  entity_ref?: string;
  post_id?: number;
  cr_no?: string;
  brn?: string;
  br_no?: string;
  brn_masked?: boolean;
  brn_status?: string;
  brc_eligible?: boolean;
  name_zh_sc?: string;
  name_zh_tc?: string;
  name_en?: string;
  status?: string;
  status_code?: string;
  incorporation_date?: string;
  annual_return_mm_dd?: string;
  entity_type?: string;
  company_type?: string;
  company_type_en?: string;
  governing_law?: string;
  registered_address?: string;
  former_names?: Array<string | FormerNameItem>;
  official_filings_summary?: {
    total_verified_documents?: number;
    latest_annual_return?: VerifiedFilingItem | null;
    incorporation_document?: VerifiedFilingItem | null;
    articles_of_association?: VerifiedFilingItem | null;
    recent_5_filings?: VerifiedFilingItem[];
    recent_filings?: VerifiedFilingItem[];
  };
  company_url?: string;
  company_url_en?: string;
  company_url_tc?: string;
  company_url_sc?: string;
  recommended_actions?: RecommendedActions;
}

export interface BatchDetailResponse {
  success: boolean;
  lang?: string;
  status?: string;
  requested_count?: number;
  delivered_count?: number;
  credits_deducted?: number;
  account_quota?: AccountQuota;
  companies?: CompanyDetailProfile[];
  unmatched_identifiers?: string[];
  message?: string;
  notice?: string;
  trial_notice?: string;
  error?: string;
  free_api_key_url?: string;
  purchase_credits?: { web_cashier_url?: string };
}

export interface AnnualReturnInspectResponse {
  success: boolean;
  free_service?: boolean;
  credits_deducted?: number;
  company?: {
    entity_ref?: string;
    name_zh?: string;
    name_zh_tc?: string;
    name_zh_sc?: string;
    name_en?: string;
    cr_no?: string;
    br_no?: string;
    brn_masked?: boolean;
    incorp_date?: string;
    status?: string;
    is_dissolved?: boolean;
    company_type?: string;
    company_url?: string;
  };
  archive_verification_status?: string;
  compliance_schedule?: {
    anniversary_date?: string;
    filing_year?: number;
    cr_deadline?: string;
    brc_deadline?: string;
    overdue_days?: number;
    overdue_tier?: number;
    tier_label?: string;
    is_current_cycle_filed?: boolean;
    has_synced_archive?: boolean;
    last_filed_year?: number;
    latest_ar_date?: string;
    latest_ar_barcode?: string;
    archive_summary_text?: string;
  };
  gov_fees?: {
    currency?: string;
    cr_gov_fee?: number;
    brc_reg_fee?: number;
    brc_levy_fee?: number;
    brc_gov_fee?: number;
    brc_penalty_fee?: number;
    brc_period_label?: string;
    gov_fee_total?: number;
  };
  apply_url?: string;
  hub_url?: string;
  error?: string;
  message?: string;
}
