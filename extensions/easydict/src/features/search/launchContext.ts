/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type { LanguageCode } from "@/core/language/types";
import { isLanguageCode } from "@/core/language/utils";
import { isRecord } from "@/shared/validation";

export interface SearchLaunchInput {
  text: string;
  manualTargetLanguage?: LanguageCode;
}

export interface SearchLaunchContext {
  initialQuery: SearchLaunchInput;
}

export function createSearchLaunchContext(input: SearchLaunchInput): SearchLaunchContext {
  return { initialQuery: input };
}

export function parseSearchLaunchContext(launchContext: unknown): SearchLaunchInput | undefined {
  if (!isRecord(launchContext) || !isRecord(launchContext.initialQuery)) return undefined;
  const { text, manualTargetLanguage } = launchContext.initialQuery;
  if (typeof text !== "string") return undefined;

  const trimmedText = text.trim();
  return isLanguageCode(manualTargetLanguage) ? { text: trimmedText, manualTargetLanguage } : { text: trimmedText };
}
