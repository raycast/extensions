export type ExtensionPreferences = Preferences;

export type TransportMode = "auto" | "wreq-js" | "impit" | "curl-impersonate" | "fetch";
export type ResolvedTransportTier = "wreq-js" | "impit" | "curl-impersonate" | "fetch";
export type TlsBrowserProfile = "firefox" | "chrome";

export type WbSearchSort = "popular" | "rate" | "priceup" | "pricedown" | "newly" | "benefit";
export type WbReviewSortMode = "newest" | "helpful" | "rating_high" | "rating_low" | "audit";
export type WbAccountViewMode = "deliveries" | "history" | "cart" | "favorites" | "summary";
export type WbHistoryStatusFilter = "all" | "purchased" | "returned" | "canceled";

export interface SearchFilterState {
  priceMin?: number;
  priceMax?: number;
  highRating?: boolean;
  originalOnly?: boolean;
  inStockOnly?: boolean;
  minRating?: number;
}

export interface RecentProductEntry {
  nmId: number;
  title: string;
  brand?: string;
  url: string;
  walletPrice?: number;
  regularPrice?: number;
  rating?: number;
  imageUrl?: string;
  inspectedAt: string;
}

export interface TransportAvailability {
  tier: ResolvedTransportTier;
  available: boolean;
  resolvedPath?: string;
  detail: string;
}

export interface TransportDetectionSnapshot {
  configuredMode: TransportMode;
  tlsBrowser: TlsBrowserProfile;
  activeTier: ResolvedTransportTier;
  activeDetail: string;
  tiers: TransportAvailability[];
  proxyConfigured: boolean;
  proxyUnsupportedOnActiveTier: boolean;
  effectiveUserAgent: string;
}
