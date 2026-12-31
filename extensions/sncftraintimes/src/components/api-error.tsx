import { List } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import PreferencesView from "../preferences";
import { isInvalidKey, isOutdatedJourney } from "../lib/errors";

export function ApiErrorView({ error }: { error: unknown }) {
  if (isInvalidKey(error)) return <PreferencesView />;
  if (isOutdatedJourney(error)) {
    return (
      <List>
        <List.EmptyView
          title="Outdated journey"
          description="SNCF changed its station IDs on 24/11/2026. Delete this journey and add it again."
        />
      </List>
    );
  }
  return null;
}

// Errors that ApiErrorView renders as a screen get no toast
export function onApiError(error: Error): void {
  if (isInvalidKey(error) || isOutdatedJourney(error)) return;
  showFailureToast(error, { title: "Error while searching for journeys" });
}
