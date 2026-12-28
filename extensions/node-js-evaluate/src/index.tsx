import { Action, ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { Language, languages, Request, Result } from "./runner";
import { CopyResult, ResultView, useRunner } from "./shared";
import RunSnippet from "./snippet";

export default function EvaluateCode() {
  const [language, setLanguage] = useState<Language>("javascript");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result>();
  const { busy, run, cancel } = useRunner();
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = getPreferenceValues<{ fastEvaluation: boolean }>().fastEvaluation && language === "javascript";
  const request: Request = { language, code, mode: "expression" };
  useEffect(() => () => clearTimeout(pending.current), []);

  function reset() {
    clearTimeout(pending.current);
    cancel();
    setResult(undefined);
  }

  async function evaluate(input: Request) {
    clearTimeout(pending.current);
    const next = await run(input);
    if (next) setResult(next);
  }

  function edit(value: string) {
    reset();
    setCode(value);
    if (live && value.trim()) pending.current = setTimeout(() => evaluate({ ...request, code: value }), 350);
  }

  const preview = result?.output.replace(/\s+/g, " ") || "(empty output)";
  const shortened = preview.length > 160 ? `${preview.slice(0, 159)}…` : preview;
  return (
    <List
      filtering={false}
      isLoading={busy}
      onSearchTextChange={edit}
      searchBarPlaceholder={live ? "Live JavaScript — enter trusted code only" : "Enter an expression and press Return"}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Language"
          value={language}
          onChange={(value) => {
            reset();
            setLanguage(value as Language);
          }}
        >
          {Object.entries(languages).map(([value, title]) => (
            <List.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      {!code.trim() ? (
        <List.EmptyView
          icon="command-icon.png"
          title={live ? "Live JavaScript Is On" : "Evaluate Code"}
          description="Try 6 * 7. Only run trusted code — it runs locally with your permissions."
        />
      ) : (
        <List.Item
          icon={result?.error ? Icon.XMarkCircle : "command-icon.png"}
          title={busy ? "Running…" : result ? shortened : code}
          accessories={[{ text: result?.type ?? languages[language] }]}
          actions={
            <ActionPanel>
              {busy ? (
                <Action title="Cancel Run" icon={Icon.Stop} onAction={reset} />
              ) : (
                <>
                  {result && result.output !== "" && !result.error && <CopyResult result={result} />}
                  {result && (
                    <Action.Push
                      title="Show Details"
                      icon={Icon.Document}
                      target={<ResultView request={request} result={result} />}
                    />
                  )}
                  <Action
                    title={result ? "Run Again" : "Evaluate Code"}
                    icon={Icon.Play}
                    onAction={() => evaluate(request)}
                  />
                  <Action.Push
                    title="Open in Snippet Editor"
                    onPush={() => clearTimeout(pending.current)}
                    icon={Icon.Terminal}
                    target={<RunSnippet initialLanguage={language} initialCode={code} />}
                  />
                  <Action.CopyToClipboard title="Copy Code" content={code} />
                </>
              )}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
