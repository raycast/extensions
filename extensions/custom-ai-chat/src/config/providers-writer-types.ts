export interface AddModelInput {
  baseUrl: string;
  apiKey?: string;
  modelId: string;
  clearApiKey?: boolean;
  sourceAlias?: string;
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
