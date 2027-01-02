import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { useState } from "react";
import { saveNextTo } from "../../lib/actions/dev-flows";
import { envExample, parseEnv, redact } from "../../lib/dev/env";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";

/** Shows the keys of an .env file with values hidden. Revealing or copying a value is always a deliberate action. */
export function EnvView({ path, prefs }: { path: string; prefs: Preferences }) {
  const { data, isLoading, error } = usePromise((p: string) => readFile(p, "utf8"), [path], {
    onError: () => undefined,
  });
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const parsed = data !== undefined ? parseEnv(data) : undefined;
  const entries = parsed?.entries ?? [];
  return (
    <List
      isLoading={isLoading}
      navigationTitle={basename(path)}
      searchBarPlaceholder={`${entries.length} variables · values hidden`}
    >
      {error && <List.EmptyView icon={Icon.Warning} title="Couldn't read the file" description={error.message} />}
      {entries.map((e) => {
        const key = `${e.key}:${e.line}`;
        const show = revealed.has(key);
        return (
          <List.Item
            key={key}
            title={e.key}
            subtitle={show ? e.value : redact(e)}
            icon={e.sensitive ? { source: Icon.Lock, tintColor: Color.Orange } : Icon.Key}
            accessories={[
              ...(e.duplicate ? [{ tag: { value: "Duplicate", color: Color.Red } }] : []),
              ...(e.empty ? [{ tag: { value: "Empty", color: Color.Yellow } }] : []),
              { text: `line ${e.line}` },
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Name" content={e.key} />
                <Action
                  title={show ? "Hide Value" : "Reveal Value"}
                  icon={show ? Icon.EyeDisabled : Icon.Eye}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={() =>
                    setRevealed((r) => {
                      const next = new Set(r);
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    })
                  }
                />
                <Action.CopyToClipboard
                  title="Copy Value"
                  content={e.value}
                  concealed
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {data !== undefined && (
                  <Action
                    title="Create Example File"
                    icon={Icon.NewDocument}
                    onAction={() => saveNextTo(path, ".env.example", envExample(data), prefs).catch(showFailure)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
      {(parsed?.invalidLines.length ?? 0) > 0 && (
        <List.Section title="Lines that aren't KEY=value">
          <List.Item
            title={`Lines ${parsed?.invalidLines.join(", ")}`}
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          />
        </List.Section>
      )}
    </List>
  );
}
