import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactElement } from "react";
import { errorMessage } from "../lib/raycast";
import { Editor } from "./Editor";

type Props = {
  /** Resolves with the text to show, or rejects with a message for the user. */
  load: () => Promise<string>;
  loadingTitle: string;
  children: (text: string) => ReactElement;
};

/** Loads text from the selection, the clipboard or a file, then hands it to a view. */
export function LoadedText({ load, loadingTitle, children }: Props) {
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
