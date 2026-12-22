import { ModelConfig } from "./types";

export const INITIAL_LISTING_MODELS: ReadonlySet<string> = new Set([
  "sale.order",
  "account.move",
  "res.partner",
  "product.product",
  "purchase.order",
]);

export function getInitialListingModels(configs: ModelConfig[]): ModelConfig[] {
  return configs.filter((config) => INITIAL_LISTING_MODELS.has(config.model));
}

export interface PrimaryLoadingInput {
  configsLoaded: boolean;
  resultsLoading: boolean;
}

export function isPrimaryResultsLoading(input: PrimaryLoadingInput): boolean {
  return !input.configsLoaded || input.resultsLoading;
}

export interface NoResultsEmptyViewInput {
  queryReady: boolean;
  primaryLoading: boolean;
  menusLoading: boolean;
  totalMatches: number;
}

export function shouldShowNoResultsEmptyView(input: NoResultsEmptyViewInput): boolean {
  return input.queryReady && !input.primaryLoading && !input.menusLoading && input.totalMatches === 0;
}
