import { List } from "@raycast/api";
import { useCallback, useState } from "react";
import { captureSelection, Selection } from "../utils/selection-action";
import { useInitialLoad } from "../utils/use-initial-load";
import AuthenticationGate from "./AuthenticationGate";
import { ErrorBoundary } from "./ErrorBoundary";
import { GenerateForm } from "../generate-text";
import { TrainingForm } from "../train-toneclone";

// Read before authentication can switch focus to a browser. Never upload on mount.
export function useSelection() {
  const [selection, setSelection] = useState<Selection>();
  useInitialLoad(
    useCallback(async () => {
      setSelection(await captureSelection());
    }, []),
  );
  return selection;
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
