export interface AddModelInput {
  baseUrl: string;
  apiKey?: string;
  modelId: string;
  displayName?: string;
  clearApiKey?: boolean;
  sourceAlias?: string;
  /** Provider the sourceAlias belongs to; needed when several providers share a Base URL. */
  sourceProviderId?: string;
  applyToAll?: boolean;
}

export interface AddModelResult {
  path: string;
  providerId: string;
  modelId: string;
}

export interface UpdateModelTarget {
  providerId: string;
  modelId: string;
}

export interface UpdateModelResult {
  path: string;
  providerId: string;
  modelId: string;
}

export interface DeleteModelResult {
  path: string;
  providerId: string;
  modelId: string;
}
