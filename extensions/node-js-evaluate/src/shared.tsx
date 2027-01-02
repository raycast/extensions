import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { evaluate, languages, Request, Result } from "./runner";

export function useRunner() {
  const current = useRef<AbortController | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => current.current?.abort(), []);

  function cancel() {
    current.current?.abort();
    setBusy(false);
  }

  async function run(request: Request) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    try {
      const result = await evaluate(request, controller.signal);
      if (!controller.signal.aborted) return result;
    } catch (error) {
      if (!controller.signal.aborted) return { error: true, output: String(error), type: "Error" };
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { busy, cancel, run };
}

export function CopyResult({ result }: { result: Result }) {
  return (
    <Action.CopyToClipboard
      title={result.error ? "Copy Error" : "Copy Result"}
      icon={Icon.Clipboard}
      content={result.output}
    />
  );
}

// A pasted fence must not turn code or program output into Markdown links or images.
function block(text: string) {
  let size = 3;
  for (const [ticks] of text.matchAll(/`+/g)) size = Math.max(size, ticks.length + 1);
  const fence = "`".repeat(size);
  return `${fence}\n${text}\n${fence}`;
}

export function ResultView({ request, result }: { request: Request; result: Result }) {
  return (
    <Detail
      navigationTitle={languages[request.language]}
      markdown={`### ${result.error ? "Error" : "Result"}\n\n${block(result.output || "(no output)")}\n\n### Code\n\n${block(request.code)}`}
      actions={
        <ActionPanel>
          {result.output !== "" && <CopyResult result={result} />}
          <Action.CopyToClipboard title="Copy Code" icon={Icon.Code} content={request.code} />
        </ActionPanel>
      }
    />
  );
}
