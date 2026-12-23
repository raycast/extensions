import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  List,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
  showToast,
  Keyboard,
} from "@raycast/api";
import { execFile } from "node:child_process";
import { useEffect, useState } from "react";
import { Keys, spokenWord, translate } from "./youdao";

type Result = Awaited<ReturnType<typeof translate>>;

async function copy(text: string) {
  await Clipboard.copy(text);
  await closeMainWindow();
  await popToRoot({ clearSearchBar: true });
}

function speak(word: string, voice: "Daniel" | "Samantha") {
  execFile("/usr/bin/say", ["-v", voice, word], (error) => {
    if (error) void showToast({ style: Toast.Style.Failure, title: `Check macOS voice availability: ${voice}` });
  });
}

function SettingsAction() {
  return <Action title="Configure Youdao Credentials" icon={Icon.Gear} onAction={openExtensionPreferences} />;
}

export default function Command() {
  const { appKey, appSecret } = getPreferenceValues<Preferences>();
  return <TranslationList appKey={appKey} appSecret={appSecret} />;
}

function TranslationList({ appKey, appSecret }: Keys) {
  const [q, setQuery] = useState("");
  const [attempt, retry] = useState(0);
  const [response, setResponse] = useState<{ query: string; result?: Result; error?: string }>();
  const { result, error } = response?.query === q ? response : {};

  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const value = await translate(q, { appKey, appSecret }, controller.signal);
        if (!controller.signal.aborted) setResponse({ query: q, result: value });
      } catch (e) {
        if (!controller.signal.aborted)
          setResponse({ query: q, error: e instanceof Error ? e.message : "Translation failed" });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, attempt, appKey, appSecret]);

  const word = result && spokenWord(q, result.text);
  const expanded =
    result &&
    [result.text, ...result.explains, ...result.web.map((w) => w.key + w.meaning)].some(
      (s) => s.length > 42 || s.includes("\n"),
    );

  function row(id: string, text: string, icon: Icon | string, subtitle?: string) {
    const full = subtitle ? `${text}\n\n${subtitle}` : text;
    return (
      <List.Item
        key={id}
        id={id}
        icon={icon}
        title={text}
        subtitle={expanded ? undefined : subtitle}
        detail={expanded ? <List.Item.Detail markdown={full.replace(/[\\`*_{}[\]()<>#!|~+.-]/g, "\\$&")} /> : undefined}
        actions={
          <ActionPanel>
            <Action
              title={id === "main" ? "Copy Translation" : "Copy Definition"}
              icon={Icon.Clipboard}
              onAction={() => copy(text)}
            />
            {word && (
              <Action
                title="Play US Pronunciation"
                icon={Icon.SpeakerOn}
                shortcut={Keyboard.Shortcut.Common.Save}
                onAction={() => speak(word, "Samantha")}
              />
            )}
            {word && (
              <Action
                title="Play UK Pronunciation"
                icon={Icon.SpeakerOn}
                shortcut={Keyboard.Shortcut.Common.Duplicate}
                onAction={() => speak(word, "Daniel")}
              />
            )}
            <SettingsAction />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      filtering={false}
      searchBarPlaceholder="Enter English or Chinese text…"
      isShowingDetail={expanded}
      isLoading={!!q && !result && !error}
      onSearchTextChange={(value) => setQuery(value.trim())}
    >
      {!q ? (
        <List.EmptyView
          icon="icon.png"
          title="Youdao Quick Translate"
          description="Type to translate, then press Return to copy a result."
        />
      ) : error ? (
        <List.Item
          icon={Icon.ExclamationMark}
          title={error}
          actions={
            <ActionPanel>
              <Action
                icon={Icon.ArrowClockwise}
                title="Retry"
                onAction={() => {
                  setResponse(undefined);
                  retry((n) => n + 1);
                }}
              />
              <SettingsAction />
            </ActionPanel>
          }
        />
      ) : !result ? (
        <List.EmptyView title="Translating…" />
      ) : (
        <>
          {row("main", result.text, "icon.png", result.phonetic)}
          {result.explains.length > 0 && (
            <List.Section title="Dictionary">
              {result.explains.map((s, i) => row(`basic-${i}`, s, Icon.Book))}
            </List.Section>
          )}
          {result.web.length > 0 && (
            <List.Section title="Web Meanings">
              {result.web.map((w, i) => row(`web-${i}`, w.meaning, Icon.Globe, w.key))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
