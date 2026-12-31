import { RestClient } from "./rest-client";

type SubscriptionType = "FREE" | "PLUS";

interface ResourceLimitSummary {
  maxCount: number;
  totalCount: number;
  countsByLanguage: Array<{
    languageCode: string;
    count: number;
  }>;
}

interface AiQuotaResponse {
  limit: number;
  used: number;
  remaining: number;
  resetAt: string;
}

export interface AiQuota {
  limit: number;
  used: number;
  remaining: number;
  resetAt: Date;
}

interface SubscriptionDetails {
  subscriptionType: SubscriptionType;
  endDate?: string;
  canAddLearningItems: boolean;
  canCreateGroups: boolean;
  limits?: {
    learningItems: ResourceLimitSummary;
    groups: ResourceLimitSummary;
  };
  /** Free daily AI allowance; null when AI is unlimited. */
  aiQuota?: AiQuotaResponse | null;
}

interface UserProfileResponse {
  userId: string;
  email: string;
  role: string;
  subscriptionDetails: SubscriptionDetails;
}

export interface UserProfile {
  id: string;
  email: string;
  isPlusUser: boolean;
  isAiUnlimited: boolean;
  aiQuota: AiQuota | null;
  canAddLearningItems: boolean;
  canCreateGroups: boolean;
  limits?: {
    learningItems: ResourceLimitSummary;
    groups: ResourceLimitSummary;
  };
}

export class UserClient {
  constructor(private readonly restClient: RestClient) {}

  async getProfile(): Promise<UserProfile> {
    const response = await this.restClient.get<UserProfileResponse>("/api/profile");
    const isPlusUser = response.subscriptionDetails.subscriptionType === "PLUS";
    const aiQuota = response.subscriptionDetails.aiQuota;
    return {
      id: response.userId,
      email: response.email,
      isPlusUser,
      isAiUnlimited: isPlusUser || response.role === "ADMIN",
      aiQuota: aiQuota ? { ...aiQuota, resetAt: new Date(aiQuota.resetAt) } : null,
      canAddLearningItems: response.subscriptionDetails.canAddLearningItems,
      canCreateGroups: response.subscriptionDetails.canCreateGroups,
      limits: response.subscriptionDetails.limits,
    };
  }
}

export type { ResourceLimitSummary };
