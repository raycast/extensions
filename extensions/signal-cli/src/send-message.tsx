import { Form, getSelectedFinderItems, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { statSync } from "node:fs";
import { ComposeForm } from "./components/ComposeForm";

async function selectedFiles(): Promise<string[]> {
  try {
    const items = await getSelectedFinderItems();
    return items.map((i) => i.path).filter((p) => statSync(p).isFile());
  } catch {
    // Finder is not frontmost or nothing is selected.
    return [];
  }
}

export default function Command(props: LaunchProps<{ arguments: Arguments.SendMessage }>) {
  const { data: files, isLoading } = usePromise(selectedFiles);
  if (isLoading) return <Form isLoading />;
  return (
    <ComposeForm
      initialRecipientQuery={props.arguments.to || undefined}
      initialMessage={props.arguments.message}
      initialFiles={files}
    />
  );
}
