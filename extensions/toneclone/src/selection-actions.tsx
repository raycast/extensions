import { Action, ActionPanel, Clipboard, Form, Icon, LaunchProps, List, showHUD, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import { SelectionForm, useSelection } from "./components/SelectionForm";
import { Preview, replaceSelection, transformSelection } from "./utils/selection-action";

function PreviewForm({ result, title }: { result: Preview; title?: string }) {
  const [output, setOutput] = useState(result.output);
  const pending = useRef(false);
  async function finish(copy: boolean) {
    if (pending.current) return;
    pending.current = true;
    try {
      if (!output.trim()) throw new Error("Enter some text first");
      if (copy) {
        await Clipboard.copy(output);
        await showHUD("Copied to clipboard");
      } else {
        const fallback = await replaceSelection({ ...result, output });
        await showHUD(fallback || "Selection replaced");
      }
    } catch (error) {
      await showFailureToast(error, { title: "Could not use preview" });
    } finally {
      pending.current = false;
    }
  }
  return (
    <Form
      {...(title ? { navigationTitle: title } : {})}
      actions={
        <ActionPanel>
          <Action title="Replace Selection" icon={Icon.Pencil} onAction={() => finish(false)} />
          <Action title="Copy and Close" icon={Icon.Clipboard} onAction={() => finish(true)} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="output"
        title="Result"
        placeholder="Edit the result before replacing or copying"
        value={output}
        onChange={setOutput}
      />
      <Form.TextArea
        id="original"
        title="Original"
        placeholder="Original selected text"
        value={result.selected}
        onChange={() => {}}
      />
      <Form.Description text="If the app or selection changes, ToneClone copies the result instead." />
    </Form>
  );
}

const choices = [
  ["reply", "Reply to Selection", "Draft an editable reply in your voice", Icon.Reply],
  ["rewrite", "Rewrite Selection in My Voice", "Replace, copy, or preview in your voice", Icon.Pencil],
  ["humanize", "Humanize Selection", "Remove AI tells and pet peeves with StyleGuard", Icon.Wand],
  ["train", "Train from Selection", "Review and save as a writing sample", Icon.Book],
] as const;

function Menu() {
  const selection = useSelection();
  const { push } = useNavigation();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  async function choose(action: (typeof choices)[number][0]) {
    if (!selection || pending.current) return;
    if (action === "train" || action === "reply") return push(<SelectionForm action={action} selection={selection} />);
    pending.current = true;
    setBusy(true);
    try {
      await transformSelection(selection, action, undefined, process.platform, (result) =>
        push(
          <PreviewForm result={result} title={result.mode === "rewrite" ? "Preview Rewrite" : "Preview Humanize"} />,
        ),
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const count = selection?.selected.trim().split(/\s+/).length;
  return (
    <List isLoading={!selection || busy} searchBarPlaceholder="Choose an action...">
      {selection && (
        <List.Section
          title={
            selection.selected
              ? count + " " + (count === 1 ? "word" : "words") + " selected"
              : "No selection found · paste text into a form"
          }
        >
          {choices.map(([key, title, subtitle, icon]) =>
            !selection.selected && (key === "rewrite" || key === "humanize") ? null : (
              <List.Item
                key={key}
                icon={icon}
                title={title}
                subtitle={subtitle}
                actions={
                  <ActionPanel>
                    <Action title={title} onAction={() => choose(key)} />
                  </ActionPanel>
                }
              />
            ),
          )}
        </List.Section>
      )}
    </List>
  );
}

export default function Command({ launchContext }: LaunchProps<{ launchContext: { preview?: Preview } }>) {
  const result = launchContext?.preview;
  return result && typeof result.output === "string" && typeof result.selected === "string" ? (
    <PreviewForm result={result} />
  ) : (
    <Menu />
  );
}
