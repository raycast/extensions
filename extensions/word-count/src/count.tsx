import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useEffect, useState } from "react";
import { count } from "./lib/count";
import { readFromSelection, readFromClipboard } from "./utils";

function quantity(value: number, unit: string) {
  return `${value.toLocaleString()} ${unit}${value === 1 ? "" : "s"}`;
}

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
        text={`${quantity(result.characters, "character")} · ${quantity(result.words, "word")}`}
      />
      <Form.Description
        text={`${quantity(result.sentences, "sentence")} · ${quantity(result.paragraphs, "paragraph")}`}
      />
      <Form.Description
        title="Time"
        text={`${quantity(result.reading_time, "minute")} to read · ${quantity(result.speaking_time, "minute")} to speak`}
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
