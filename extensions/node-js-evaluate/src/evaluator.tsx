import { Action, ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { Language, languages, Request, Result } from "./runner";
import { CopyResult, ResultView, useRunner } from "./shared";
import RunSnippet from "./snippet";
import { useLanguage } from "./language";

const settings = {
  javascript: { pref: "fastEvaluation", delay: 150 },
  typescript: { pref: "liveTypeScript", delay: 200 },
  python: { pref: "livePython", delay: 200 },
  go: { pref: "liveGo", delay: 400 },
} as const;

export function Evaluator({ fixedLanguage }: { fixedLanguage?: Language }) {
  const [language, choose] = useLanguage("expression", fixedLanguage);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result>();
  const { busy, run, cancel } = useRunner();
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const deferredError = useRef<Result | undefined>(undefined);
  const { pref, delay } = settings[language];
  const live = getPreferenceValues<Record<typeof pref, boolean>>()[pref] === true;
  const request: Request = { language, code, mode: "expression" };
  useEffect(() => () => clearTimeout(pending.current), []);

  function reset() {
    clearTimeout(pending.current);
    deferredError.current = undefined;
    cancel();
    setResult(undefined);
  }

  // During the grace period reveal the original error instead of running the code twice.
  function flushPending() {
    clearTimeout(pending.current);
    if (!deferredError.current) return false;
    setResult(deferredError.current);
    deferredError.current = undefined;
    return true;
  }

  async function evaluate(input: Request, automatic = false) {
    if (flushPending()) return;
    const next = await run(input);
    if (!next) return;
    if (automatic && next.error) {
      deferredError.current = next;
      pending.current = setTimeout(flushPending, 500);
    } else {
      setResult(next);
    }
  }

  function edit(value: string) {
    reset();
    setCode(value);
    if (live && value.trim()) pending.current = setTimeout(() => evaluate({ ...request, code: value }, true), delay);
  }

  const icon = fixedLanguage ? `${language}.png` : "command-icon.png";
  const label = languages[language];
  const preview = result?.output.replace(/\s+/g, " ") || "(empty output)";
  const shortened = preview.length > 160 ? `${preview.slice(0, 159)}…` : preview;
  return (
    <List
      filtering={false}
      isLoading={busy}
      onSearchTextChange={edit}
      searchBarPlaceholder={
        live ? `Live ${label} — enter trusted code only` : `${label} — enter an expression and press Return`
      }
      searchBarAccessory={
        fixedLanguage ? null : (
          <List.Dropdown
            tooltip="Language"
            storeValue={false}
            value={language}
            onChange={(value) => {
              reset();
              choose(value);
            }}
          >
            {Object.entries(languages).map(([value, title]) => (
              <List.Dropdown.Item key={value} value={value} title={title} icon={`${value}.png`} />
            ))}
          </List.Dropdown>
        )
      }
    >
      {!code.trim() ? (
        <List.EmptyView
          icon={icon}
          title={live ? `Live ${label} Is On` : fixedLanguage ? `Evaluate ${label}` : "Evaluate Code"}
          description="Try 6 * 7. Only run trusted code — it runs locally with your permissions."
        />
      ) : (
        <List.Item
          icon={result?.error ? Icon.XMarkCircle : icon}
          title={busy ? "Running…" : result ? shortened : code}
          accessories={[...(live ? [{ tag: "Live" }] : []), { text: result?.type ?? label }]}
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
                    onPush={flushPending}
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
