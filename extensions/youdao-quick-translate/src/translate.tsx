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
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { useRef, useState } from "react";
import { spokenWord, translate } from "./youdao";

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
  const [q, setQuery] = useState("");
  const abortable = useRef<AbortController | null>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async (query: string) => {
      // Clearing the field must cancel both an outstanding delay and a live request.
      const signal = abortable.current?.signal;
      if (!query || !signal) return;
      await delay(350, undefined, { signal });
      const result = await translate(query, getPreferenceValues<Preferences>(), signal);
      return { query, result };
    },
    [q],
    { abortable, onError: () => undefined }, // Errors are shown inline with a retry action.
  );
  const result = data?.query === q && !isLoading && !error ? data.result : undefined;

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
                shortcut={{ modifiers: ["ctrl", "opt"], key: "u" }}
                onAction={() => speak(word, "Samantha")}
              />
            )}
            {word && (
              <Action
                title="Play UK Pronunciation"
                icon={Icon.SpeakerOn}
                shortcut={{ modifiers: ["ctrl", "opt"], key: "b" }}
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
      isLoading={!!q && isLoading}
      onSearchTextChange={(value) => setQuery(value.trim())}
    >
      {!q ? (
        <List.EmptyView
          icon="icon.png"
          title="Youdao Quick Translate"
          description="Type to translate, then press Return to copy a result."
        />
      ) : error && !isLoading ? (
        <List.Item
          icon={Icon.ExclamationMark}
          title={error.message}
          actions={
            <ActionPanel>
              <Action icon={Icon.ArrowClockwise} title="Retry" onAction={() => void revalidate()} />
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
