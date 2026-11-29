export interface Preferences {
  language?: string;
  defaultAction?: "copy" | "paste";
  autoDetectContext?: boolean;
  showDetailByDefault?: boolean;
  apiBaseUrl?: string;
}

export type DiscountType = "percent" | "amount" | "shipping" | "gift" | "unknown";
export type CouponQuality = "high" | "medium" | "low";
export type CouponRestriction = "sitewide" | "strong" | "weak" | "min_order" | "none";

export interface CouponFeedbackStats {
  success: number;
  fail: number;
}

export interface Coupon {
  code: string;
  title: string;
  discountType: DiscountType;
  discountValue: number | null;
  currency: string | null;
  verified: boolean;
  successRate: number | null;
  lastWorkedAt: number | null;
  expiresAt: number | null;
  usedToday: number | null;
  exclusive: boolean;
  conditions: string | null;
  sources: string[];
  feedback: CouponFeedbackStats | null;
  restriction: CouponRestriction;
  quality: CouponQuality;
  testedOk: boolean;
  savingPct: number | null;
  pinned: boolean;
  score: number;
}

export interface StoreInfo {
  name: string;
  logo: string | null;
  successRate24h: number | null;
}

export interface SearchCouponsResponse {
  ok: boolean;
  error?: string;
  domain: string;
  url: string;
  store: StoreInfo;
  coupons: Coupon[];
  lowQuality: Coupon[];
  total: number;
  ms: number;
  fetchedAt: number;
}

export interface StoreSuggestion {
  name: string;
  domain: string;
  logo: string | null;
  coupons: number | null;
}

export interface SearchStoresResponse {
  ok: boolean;
  stores: StoreSuggestion[];
}

export interface FeedbackResponse {
  ok: boolean;
  error?: string;
  status?: string;
  stats?: {
    success_count: number;
    fail_count: number;
  };
}

export interface ReportResponse {
  ok: boolean;
  error?: string;
  status?: "pending" | "approved" | "duplicate" | "already_reported";
  id?: number;
}

export interface SavedShop {
  domain: string;
  name: string;
  logo?: string | null;
  couponCount?: number;
  lastVisitedAt: number;
}

export interface DetectedContext {
  domain: string;
  url: string;
  source: "browser" | "clipboard";
  browserName?: string;
}
