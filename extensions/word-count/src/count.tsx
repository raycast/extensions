import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useEffect, useState } from "react";
import { count } from "./lib/count";
import { formatCount, readFromSelection, readFromClipboard } from "./utils";

export default function Command() {
  const [text, setText] = useState("");
  const [includeWhitespace, setIncludeWhitespace] = useState(true);
  const result = count(text, includeWhitespace);

  useEffect(() => {
    (async () => {
      let content = await readFromSelection();

      if (!content) {
        content = await readFromClipboard();
      }

      setText(content);
    })();
  }, []);

  const actions = (
    <ActionPanel>
      <Action
        title="Toggle Whitespace"
        onAction={() => setIncludeWhitespace(!includeWhitespace)}
        shortcut={{
          modifiers: ["cmd"],
          key: "t",
        }}
        icon={Icon.Switch}
      />
      <Action
        title="Clear Text"
        onAction={() => setText("")}
        shortcut={{
          modifiers: ["cmd"],
          key: "e",
        }}
        icon={Icon.Trash}
      />
    </ActionPanel>
  );

  return (
    <Form actions={actions}>
      <Form.Description
        title="Count"
        text={`${formatCount(result.characters, "character")} · ${formatCount(result.letters, "letter")} · ${formatCount(result.words, "word")}`}
      />
      <Form.Description
        text={`${formatCount(result.sentences, "sentence")} · ${formatCount(result.paragraphs, "paragraph")}`}
      />
      <Form.Description
        title="Time"
        text={`${formatCount(result.reading_time, "minute")} to read · ${formatCount(result.speaking_time, "minute")} to speak`}
      />
      <Form.TextArea id="text" title="Text to Count" placeholder="Start typing..." value={text} onChange={setText} />
      <Form.Checkbox
        id="include-whitespace"
        title="Options"
        label="Include whitespace in character count"
        value={includeWhitespace}
        onChange={setIncludeWhitespace}
      />
    </Form>
  );
}
