import { Action, ActionPanel, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { Failure } from "./failure.tsx";
import { marked } from "./lib/direction.ts";
import { useGive } from "./lib/give.ts";
import { polish, type PolishRequest } from "./lib/polish.ts";

export function PolishView(request: PolishRequest) {
  const { paste, copy } = useGive();
  // Aborted when the view is left; then there is nothing to report.
  const leaving = useRef<AbortController>(null);
  const {
    data: variants,
    error,
    isLoading,
    revalidate,
  } = usePromise(() => polish(request, leaving.current!.signal), [], {
    abortable: leaving,
    // The view shows the error itself.
    onError: () => {},
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search versions…">
      {error ? (
        <Failure title="Could Not Polish" message={error.message} retry={revalidate} />
      ) : (
        variants?.map((variant) => (
          <List.Item
            key={variant}
            title={marked(variant)}
            actions={
              <ActionPanel>
                {/* Raycast gives ↵ to the first action and ⌘↵ to the second. */}
                <Action
                  title="Copy Sentence"
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                  onAction={() => copy(() => variant)}
                />
                <Action title="Paste Sentence" onAction={() => paste(() => variant)} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
