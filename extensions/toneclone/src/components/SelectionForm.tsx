import { List } from "@raycast/api";

import { captureSelection, Selection } from "../utils/selection-action";
import { useInitialLoad } from "../utils/use-initial-load";
import AuthenticationGate from "./AuthenticationGate";
import { ErrorBoundary } from "./ErrorBoundary";
import { GenerateForm } from "../generate-text";
import { TrainingForm } from "../train-toneclone";

// Read before authentication can switch focus to a browser. Never upload on mount.
export function useSelection() {
  return useInitialLoad(captureSelection).data;
}

export function SelectionForm({
  action,
  selection,
  instructions,
}: {
  action: "reply" | "train";
  selection?: Selection;
  instructions?: string;
}) {
  if (!selection) return <List isLoading />;
  return (
    <ErrorBoundary>
      <AuthenticationGate>
        {action === "reply" ? (
          <GenerateForm reply={selection.selected} instructions={instructions} />
        ) : (
          <TrainingForm sample={selection.selected} />
        )}
      </AuthenticationGate>
    </ErrorBoundary>
  );
}
