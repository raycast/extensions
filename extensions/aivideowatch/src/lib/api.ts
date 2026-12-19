export const MODELS_API_URL = 'https://aivideowatch.com/api/v1/models.json';
export const PRICING_API_URL = 'https://aivideowatch.com/api/v1/pricing.json';

export interface RetailOffer {
  toolSlug: string;
  toolName: string;
  resolution: string;
  audio: string;
  headlineTier: string | null;
  creditsPerSecond: number | null;
  monthlyPriceUsd: number | null;
  monthlyCredits: number | null;
  pricePerSecondUsd: number;
  pricePer10sUsd: number;
  pricePerMinUsd: number;
  markupVsCheapestPct: number | null;
  isEntryTierLocked: boolean;
  lastVerifiedAt: string;
}

export interface ApiOffer {
  toolSlug: string;
  toolName: string;
  resolution: string;
  audio: string;
  costPerSecondUsd: number;
  costPer10sUsd: number;
  costPerMinUsd: number;
  billingUnit: string | null;
  markupVsCheapestPct: number | null;
  lastVerifiedAt: string;
}

export interface ModelRecord {
  slug: string;
  name: string;
  modelNorm: string;
  creatorCompany: string;
  family: string;
  isKeyModel: boolean;
  status: string;
  maxResolution: string | null;
  resolutions: string[];
  maxDurationSec: number | null;
  nativeAudio: boolean;
  releaseYear: number | null;
  canonicalUrl: string;
  platformCount: number;
  retailPlatformCount: number;
  apiPlatformCount: number;
  cheapestRetailPpsUsd: number | null;
  cheapestRetailPerMinUsd: number | null;
  cheapestRetailToolSlug: string | null;
  cheapestRetailToolName: string | null;
  medianRetailPpsUsd: number | null;
  maxRetailPpsUsd: number | null;
  cheapestApiPpsUsd: number | null;
  cheapestApiPerMinUsd: number | null;
  cheapestApiToolSlug: string | null;
  cheapestApiToolName: string | null;
  arbitrageSpreadMultiple: number | null;
  spreadPct: number | null;
  retailOffers: RetailOffer[];
  apiOffers: ApiOffer[];
}

export interface ModelsResponse {
  meta: {
    name: string;
    version: string;
    attribution: string;
    lastVerifiedAt: string;
    modelCount: number;
  };
  models: ModelRecord[];
}

export interface ToolPlan {
  planSlug: string;
  name: string;
  isFree: boolean;
  isEntryPaid: boolean;
  monthlyPriceUsd: number | null;
  annualMonthlyEquivUsd: number | null;
  monthlyCredits: number | null;
  watermarkFree: boolean;
  commercialRights: boolean;
  modelAccessNote: string | null;
  lastVerifiedAt: string;
}

export interface ToolRecord {
  slug: string;
  name: string;
  company: string;
  categorySlug: string;
  categoryName: string;
  status: string;
  canonicalUrl: string;
  websiteUrl: string;
  pricingUrl: string;
  verifiedAt: string;
  billingModel: string;
  hasFreeTier: boolean;
  freeTierSummary: string | null;
  entryPaidTierName: string | null;
  entryPaidMonthlyUsd: number | null;
  entryPaidAnnualEquivUsd: number | null;
  hasEntryTierLock: boolean;
  entryTierLockSummary: string | null;
  effectiveCostPerSec720pUsd: number | null;
  effectiveCostPerSec1080pUsd: number | null;
  effectiveCostPerSec4kUsd: number | null;
  apiAvailable: boolean;
  apiMinCostPerSecUsd: number | null;
  api1080pCostPerSecUsd: number | null;
  valueScore: number | null;
  watermarkPaidTier: string;
  commercialRightsPaid: boolean;
  creditRolloverPolicy: string;
  modelsHostedCount: number;
  verdictBluf: string | null;
  plans: ToolPlan[];
}

export interface PricingResponse {
  meta: {
    name: string;
    attribution: string;
    methodologyUrl: string;
    lastVerifiedAt: string;
    toolCount: number;
    activeToolCount: number;
    modelCount: number;
    planCount: number;
  };
  marketSummary: {
    median1080pPerSecUsd: number | null;
    medianApi1080pPerSecUsd: number | null;
    cheapest1080p: { slug: string; name: string; costPerSec: number; costPerMin: number } | null;
    cheapestApi: { slug: string; name: string; costPerSec: number; costPerMin: number } | null;
  };
  tools: ToolRecord[];
}

export interface NormalizedOffer {
  offerType: 'retail' | 'api';
  toolSlug: string;
  toolName: string;
  resolution: string;
  audio: string;
  pricePerSecondUsd: number;
  pricePer10sUsd: number;
  pricePerMinUsd: number;
  markupVsCheapestPct: number | null;
  detailLabel: string;
  isEntryTierLocked: boolean;
  lastVerifiedAt: string;
}

export async function fetchModels(): Promise<ModelsResponse> {
  const res = await fetch(MODELS_API_URL, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'raycast-aivideowatch/1.0.0 (+https://aivideowatch.com)',
    },
  });
  if (!res.ok) {
    throw new Error(`AIVideoWatch models API returned HTTP ${res.status}`);
  }
  return (await res.json()) as ModelsResponse;
}

export async function fetchPricing(): Promise<PricingResponse> {
  const res = await fetch(PRICING_API_URL, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'raycast-aivideowatch/1.0.0 (+https://aivideowatch.com)',
    },
  });
  if (!res.ok) {
    throw new Error(`AIVideoWatch pricing API returned HTTP ${res.status}`);
  }
  return (await res.json()) as PricingResponse;
}

export function formatPps(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'Pending';
  return `$${value.toFixed(value < 0.01 ? 4 : 3)}/s`;
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(2)}`;
}

export function getModelOffers(
  model: ModelRecord,
  offerType: 'all' | 'retail' | 'api' = 'all',
  resolution = 'any',
): NormalizedOffer[] {
  const resNorm = resolution.trim().toLowerCase();
  const list: NormalizedOffer[] = [];

  if (offerType === 'all' || offerType === 'retail') {
    for (const r of model.retailOffers ?? []) {
      list.push({
        offerType: 'retail',
        toolSlug: r.toolSlug,
        toolName: r.toolName,
        resolution: r.resolution,
        audio: r.audio,
        pricePerSecondUsd: r.pricePerSecondUsd,
        pricePer10sUsd: r.pricePer10sUsd,
        pricePerMinUsd: r.pricePerMinUsd,
        markupVsCheapestPct: r.markupVsCheapestPct,
        detailLabel: r.headlineTier ?? 'Retail subscription',
        isEntryTierLocked: r.isEntryTierLocked,
        lastVerifiedAt: r.lastVerifiedAt,
      });
    }
  }

  if (offerType === 'all' || offerType === 'api') {
    for (const a of model.apiOffers ?? []) {
      list.push({
        offerType: 'api',
        toolSlug: a.toolSlug,
        toolName: a.toolName,
        resolution: a.resolution,
        audio: a.audio,
        pricePerSecondUsd: a.costPerSecondUsd,
        pricePer10sUsd: a.costPer10sUsd,
        pricePerMinUsd: a.costPerMinUsd,
        markupVsCheapestPct: a.markupVsCheapestPct,
        detailLabel: a.billingUnit ?? 'Pay-per-second API',
        isEntryTierLocked: false,
        lastVerifiedAt: a.lastVerifiedAt,
      });
    }
  }

  return list
    .filter((o) => {
      if (resNorm && resNorm !== 'any' && o.resolution.toLowerCase() !== resNorm) {
        return false;
      }
      return Number.isFinite(o.pricePerSecondUsd);
    })
    .sort((a, b) => a.pricePerSecondUsd - b.pricePerSecondUsd);
}
