import { ModelConfig } from "./types";

export function getInitialListingModels(configs: ModelConfig[]): ModelConfig[] {
  return [...configs];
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
