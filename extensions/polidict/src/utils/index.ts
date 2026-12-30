import type { ResourceLimitSummary } from "../api/user-client";
import { ApiError, BadRequestError } from "../api/rest-client";
import { getLanguageDisplayName } from "./language-display";

export { playSpeech } from "./speech";
export { getLanguageDisplayName } from "./language-display";

export const SUPPORT_EMAIL = "support@polidict.com";

function hashString(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(36);
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) {
      return null;
    }

    const normalizedPayload = payload
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const decodedPayload = Buffer.from(normalizedPayload, "base64").toString("utf8");
    return JSON.parse(decodedPayload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function getAuthIdentityFromToken(token: string | null): string {
  if (!token) {
    return "anonymous";
  }

  const payload = parseJwtPayload(token);
  const subject = payload?.sub;
  if (typeof subject === "string" && subject.length > 0) {
    return `sub:${subject}`;
  }

  return `token-${hashString(token)}`;
}

export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export function formatDefinitionText(
  def: { definition?: string; translation?: string; comment?: string } | undefined,
  fallback = "—",
): string {
  if (!def) return fallback;

  const primary =
    def.translation && def.definition ? `${def.translation} — ${def.definition}` : def.translation || def.definition;
  const parts = [primary, def.comment].filter((part): part is string => typeof part === "string" && part.length > 0);

  return parts.length ? parts.join(" — ") : fallback;
}

export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

export interface UserError {
  title: string;
  description: string;
}

export const AI_DAILY_LIMIT_ERROR: UserError = {
  title: "Daily AI limit reached",
  description: "You've used today's free AI requests. Get Polidict Plus for unlimited AI, or try again tomorrow.",
};

const ERROR_CODE_MESSAGES: Record<string, UserError> = {
  GROUP_ALREADY_EXISTS: {
    title: "Group already exists",
    description: "A group with this name already exists.",
  },
  LEARNING_ITEM_ALREADY_EXISTS: {
    title: "Already exists",
    description: "A learning item with this text already exists.",
  },
  MAX_NUMBER_OF_LEARNING_ITEMS: {
    title: "Limit reached",
    description: formatLearningItemsLimitMessage(),
  },
  MAX_NUMBER_OF_GROUPS: {
    title: "Limit reached",
    description: formatGroupsLimitMessage(),
  },
  AI_DAILY_LIMIT_REACHED: AI_DAILY_LIMIT_ERROR,
};

/** Plus accounts only reach the backend abuse guard, never an upgrade prompt. */
export const ACCOUNT_SAFETY_LIMIT_ERROR: UserError = {
  title: "Account limit reached",
  description: `This account reached a safety limit that protects Polidict from automated abuse. It sits far above normal use, and we've been notified. Contact ${SUPPORT_EMAIL} if you need more room.`,
};

export function limitToast({ title, description }: UserError) {
  return { title, message: description };
}

export function learningItemsLimitError(isPlusUser: boolean, summary?: ResourceLimitSummary): UserError {
  return isPlusUser
    ? ACCOUNT_SAFETY_LIMIT_ERROR
    : {
        title: "Limit Reached",
        description: formatLearningItemsLimitMessage(summary),
      };
}

export function groupsLimitError(isPlusUser: boolean, summary?: ResourceLimitSummary): UserError {
  return isPlusUser
    ? ACCOUNT_SAFETY_LIMIT_ERROR
    : {
        title: "Limit Reached",
        description: formatGroupsLimitMessage(summary),
      };
}

export function formatLearningItemsLimitMessage(summary?: ResourceLimitSummary): string {
  if (!summary) {
    return "Free accounts can save up to 100 words total across all languages. Upgrade to Polidict Plus for unlimited words.";
  }

  return `Free accounts can save up to ${summary.maxCount} words total across all languages. You already have ${summary.totalCount}: ${formatLanguageBreakdown(summary)}. Upgrade to Polidict Plus for unlimited words.`;
}

export function formatGroupsLimitMessage(summary?: ResourceLimitSummary): string {
  if (!summary) {
    return "Free accounts can create up to 3 groups total across all languages. Upgrade to Polidict Plus for unlimited groups.";
  }

  return `Free accounts can create up to ${summary.maxCount} groups total across all languages. You already have ${summary.totalCount}: ${formatLanguageBreakdown(summary)}. Upgrade to Polidict Plus for unlimited groups.`;
}

function formatLanguageBreakdown(summary: ResourceLimitSummary): string {
  return summary.countsByLanguage
    .map(({ languageCode, count }) => {
      const languageName = getLanguageDisplayName({ languageCode });
      return `${languageName}: ${count}`;
    })
    .join(", ");
}

export function formatRaycastError(error: unknown): UserError {
  if (error instanceof BadRequestError && error.errorDetails?.limitReason === "ACCOUNT_SAFETY")
    return ACCOUNT_SAFETY_LIMIT_ERROR;

  if (error instanceof BadRequestError && error.errorDetails?.errorCode) {
    const mapped = ERROR_CODE_MESSAGES[error.errorDetails.errorCode];
    if (mapped) {
      return mapped;
    }
  }

  if (error instanceof TypeError) {
    return {
      title: "Connection error",
      description: "Could not connect to the server. Please check your internet connection and try again.",
    };
  }

  if (error instanceof ApiError && error.status === 409) {
    return {
      title: "Changed somewhere else",
      description: "Your changes were not saved. Open the word again and repeat them.",
    };
  }

  if (error instanceof ApiError && error.status === 429) {
    return {
      title: "Too many requests",
      description: "Please try again later.",
    };
  }

  if (error instanceof ApiError && error.status === 400) {
    return {
      title: "Bad request",
      description: error.body || "The server rejected the request.",
    };
  }

  if (error instanceof ApiError && error.status >= 500) {
    return {
      title: "Internal error",
      description: `Something went wrong on our end. Please try again later or contact ${SUPPORT_EMAIL} if the problem persists.`,
    };
  }

  return {
    title: "Something went wrong",
    description: `An unexpected error occurred. Please try again or contact ${SUPPORT_EMAIL} if the problem persists.`,
  };
}
