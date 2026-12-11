import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactElement } from "react";
import { errorMessage } from "../lib/raycast";
import { Editor } from "./Editor";

type Props<T> = {
  /** Resolves with what to show, or rejects with a message for the user. */
  load: () => Promise<T>;
  loadingTitle: string;
  children: (loaded: T) => ReactElement;
};

/** Loads text from the selection, the clipboard or a file, then hands it to a view. */
export function LoadedText<T>({ load, loadingTitle, children }: Props<T>) {
  const { data, error, isLoading } = usePromise(load, [], { failureToastOptions: { title: "Nothing to preview" } });

  if (data !== undefined) return children(data);
  if (error) {
    return (
      <Detail
        markdown={`# Nothing to preview\n\n${errorMessage(error)}`}
        actions={
          <ActionPanel>
            <Action.Push title="Open Editor" icon={Icon.Pencil} target={<Editor />} />
          </ActionPanel>
        }
      />
    );
  }
  return <Detail isLoading={isLoading} markdown={`_${loadingTitle}…_`} />;
}
