import { useEffect, useState, useRef } from "react";
import { Form, Action, ActionPanel, Icon, showToast, Toast } from "@raycast/api";
import { b64Encode, b64Decode, detectBase64, detectAnyText, classifyPrefill } from "./lib/pure";
import { usePrefill } from "./lib/prefill";
import { RadioGroup, type RadioOption } from "./lib/radio";

type Mode = "encode" | "decode";

const MODES = [
  { value: "encode", label: "Encode (Text → Base64)" },
  { value: "decode", label: "Decode (Base64 → Text)" },
] satisfies RadioOption<Mode>[];

export default function Command() {
  // 单次读取：detector 数组任一命中即采用、返回同一段原文，再按固定优先序分类——
  // 此前各调两次 usePrefill 并行读取，注入的文本与模式由到达顺序决定（Greptile「Prefill races choose the mode」）
  const { text: prefill, loaded: prefillLoaded } = usePrefill([detectBase64, detectAnyText]);
  const [mode, setMode] = useState<Mode>("encode");
  const [input, setInput] = useState("");
  const [edited, setEdited] = useState(false); // 用户输入过即锁存：晚到的预填不得覆盖用户输入
  const injected = useRef(false); // 预填只注入一次
  const [result, setResult] = useState("");

  // 预填注入：一次性写入 Input state（与 json-format/timestamp 同款，已验证可靠）。
  // 智能 Mode：是合法 Base64 → 解码 Mode；普通文本 → 编码 Mode。分类只看文本本身，与到达顺序无关
  useEffect(() => {
    if (prefill && !edited && !injected.current) {
      setInput(prefill);
      const m: Mode = classifyPrefill(prefill, [
        { detect: detectBase64, kind: "decode" },
        { detect: detectAnyText, kind: "encode" },
      ]) ?? "encode";
      setMode(m);
      apply(m, prefill);
      injected.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const effective = input;
  const effectiveMode: Mode = mode;

  const apply = (m: Mode, text: string) => {
    if (!text) {
      setResult("");
      return;
    }
    try {
      setResult(m === "encode" ? b64Encode(text) : b64Decode(text));
    } catch (e) {
      setResult("");
      showToast(Toast.Style.Failure, "Decode failed", e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Form
      isLoading={!prefillLoaded}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Result"
            content={result}
            onCopy={async () => {
              await showToast(Toast.Style.Success, "Copied", result);
            }}
          />
          <Action.Paste title="Paste to Frontmost App" content={result} shortcut={{ modifiers: ["cmd"], key: "return" }} />
          <Action
            title="Swap Input & Output"
            icon={Icon.Repeat}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
            onAction={() => {
              setInput(result);
              const reverse: Mode = effectiveMode === "encode" ? "decode" : "encode";
              setMode(reverse);
              apply(reverse, result);
            }}
          />
          <Action
            title="Convert Result to URL-safe"
            icon={Icon.Link}
            onAction={() => {
              if (result) setResult(result.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
            }}
          />
          <Action
            title="Clear"
            icon={Icon.Trash}
            shortcut={{ modifiers: ["ctrl"], key: "k" }}
            onAction={() => {
              setInput("");
              setResult("");
            }}
          />
        </ActionPanel>
      }
    >
      <RadioGroup id="b64-mode" title="Mode" value={effectiveMode} options={MODES} onChange={(v) => { setMode(v); apply(v, input); }} />

      <Form.TextArea
        id="input"
        title="Input"
        placeholder={effectiveMode === "encode" ? "Text (Unicode / Emoji supported)" : "Base64 (URL-safe & missing padding tolerated)"}
        value={input}
        onChange={(t) => {
          setEdited(true);
          setInput(t);
          apply(mode, t);
        }}
        enableMarkdown={false}
      />

      <Form.Separator />

      <Form.TextArea id="result" title="Result" value={result} onChange={() => { /* read-only result */ }} enableMarkdown={false} />
    </Form>
  );
}
