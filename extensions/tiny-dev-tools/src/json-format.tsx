import { useMemo, useState } from "react";
import { Form, Action, ActionPanel, Icon, showToast, Toast, Clipboard } from "@raycast/api";
import { formatJson, detectJson, copyableText } from "./lib/pure";
import { usePrefill } from "./lib/prefill";
import { RadioGroup, type RadioOption } from "./lib/radio";

type Indent = "0" | "2" | "4";

const INDENTS = [
  { value: "2", label: "2-space indent" },
  { value: "4", label: "4-space indent" },
  { value: "0", label: "Minify (no whitespace)" },
] satisfies RadioOption<Indent>[];

export default function Command() {
  const { text: prefill, loaded: prefillLoaded } = usePrefill(detectJson);
  const [raw, setRaw] = useState("");
  const [indent, setIndent] = useState<Indent>("2");
  const [sort, setSort] = useState(false);
  const [originText, setOriginText] = useState<string | null>(null);
  const [edited, setEdited] = useState(false); // 用户输入过即锁存：晚到的预填不得覆盖用户输入

  // 预填到达时注入输入并维持载入提示（与迁移前行为一致）
  useMemo(() => {
    if (prefill && !edited) {
      setRaw(prefill);
      setOriginText(prefill);
    }
  }, [prefill]);

  const outcome = useMemo(() => (raw.trim() ? formatJson(raw, Number(indent), sort) : null), [raw, indent, sort]);

  // Validate摘要
  let info: string;
  if (!outcome) info = "";
  else if (outcome.ok) {
    const bytes = outcome.text.length;
    info = `✓ Valid JSON · ${bytes} chars · ${indent === "0" ? "minified" : indent + "-space indent"}${sort ? " · keys sorted" : ""}`;
  } else {
    const { line, column, message } = outcome.error;
    info = `✗ ${message}${line ? ` (line ${line}, col ${column})` : ""}`;
  }

  return (
    <Form
      isLoading={!prefillLoaded}
      actions={
        <ActionPanel>
          {/* 先判断再复制 / 粘贴：结果无效时不得把空串写入剪贴板或前台应用 */}
          <Action
            title="Copy Result"
            icon={Icon.Clipboard}
            onAction={async () => {
              const text = outcome?.ok ? copyableText(outcome.text) : null;
              if (text === null) {
                await showToast(Toast.Style.Failure, "Invalid JSON, nothing to copy");
                return;
              }
              await Clipboard.copy(text);
              await showToast(Toast.Style.Success, "Formatted result copied");
            }}
          />
          <Action
            title="Paste to Frontmost App"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd"], key: "return" }}
            onAction={async () => {
              const text = outcome?.ok ? copyableText(outcome.text) : null;
              if (text === null) {
                await showToast(Toast.Style.Failure, "Invalid JSON, nothing to paste");
                return;
              }
              await Clipboard.paste(text);
            }}
          />
          <Action
            title="Copy Error Message"
            icon={Icon.ExclamationMark}
            onAction={async () => {
              const message = outcome && !outcome.ok ? copyableText(outcome.error.message) : null;
              if (message === null) return;
              await Clipboard.copy(message);
              await showToast(Toast.Style.Success, "Error message copied", message);
            }}
          />
        </ActionPanel>
      }
    >
      <RadioGroup id="json-indent" title="Indent" value={indent} options={INDENTS} onChange={setIndent} />

      <Form.Checkbox id="sort" title="" label="Sort keys recursively" value={sort} onChange={setSort} storeValue />

      <Form.Separator />

      <Form.TextArea
        id="raw"
        title="JSON Input"
        placeholder='Paste JSON, e.g. {"a":1}'
        value={raw}
        onChange={(t) => {
          setEdited(true);
          setRaw(t);
        }}
        enableMarkdown={false}
      />

      <Form.Separator />

      <Form.TextArea
        id="pretty"
        title={outcome?.ok === false ? "Error" : "Result"}
        info={info}
        value={outcome?.ok ? outcome.text : ""}
        onChange={() => {
          /* 结果区只读 */
        }}
        enableMarkdown={false}
      />
      {/* 来源中性：预填可能来自选区或剪贴板，Hook 不暴露来源 */}
      {originText ? <Form.Description text={`Auto-loaded (${originText.length} chars)`} /> : null}
    </Form>
  );
}
