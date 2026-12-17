/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type { LaunchProps } from "@raycast/api";

import { checkIfPreferredLanguagesConflict } from "@/features/search/LanguageConflictError";
import { parseSearchLaunchContext } from "@/features/search/launchContext";
import SearchWord from "@/features/search/SearchWord";
import { logTrace } from "@/shared/logger";

logTrace("Easydict", "module loaded");

export default function (
  props: LaunchProps<{
    arguments: Arguments.Easydict;
    launchContext?: { initialQuery?: unknown };
  }>,
) {
  const isConflict = checkIfPreferredLanguagesConflict();
  if (isConflict) {
    return isConflict;
  }

  const launchInput = parseSearchLaunchContext(props.launchContext);
  if (launchInput) {
    return <SearchWord initialQueryText={launchInput.text} initialTargetLanguage={launchInput.manualTargetLanguage} />;
  }

  const queryText = props.arguments.queryText?.trim() || props.fallbackText?.trim();
  return <SearchWord initialQueryText={queryText || undefined} />;
}
