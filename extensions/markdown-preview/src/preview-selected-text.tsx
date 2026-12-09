import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Editor } from "./components/Editor";
import { Preview } from "./components/Preview";
import { selectedText } from "./lib/sources";

export default function PreviewSelectedText() {
  const { data, error, isLoading } = usePromise(selectedText, [], {
    failureToastOptions: { title: "No text selected" },
  });

  if (data) return <Preview markdown={data} />;
  // Nothing selected: fall back to the editor and its saved draft.
  if (error) return <Editor />;
  return <Detail isLoading={isLoading} markdown="_Reading the selection…_" />;
}
