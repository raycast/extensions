import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { SetupView } from "./components/SetupView";
import { createNordPassClient } from "./lib/create-client";
import { NordPassCliError } from "./lib/types";

type PresetKey = "password-20" | "password-32" | "password-no-ambiguous" | "passphrase-4" | "passphrase-6";

interface GeneratedEntry {
  id: string;
  value: string;
  kind: "Password" | "Passphrase";
}

const PRESETS: { key: PresetKey; title: string }[] = [
  { key: "password-20", title: "Strong Password (20 chars)" },
  { key: "password-32", title: "Extra Strong Password (32 chars)" },
  { key: "password-no-ambiguous", title: "Readable Password (20 chars, no 0O/1lI)" },
  { key: "passphrase-4", title: "Passphrase (4 words)" },
  { key: "passphrase-6", title: "Passphrase (6 words)" },
];

export default function GeneratePasswordCommand() {
  const [preset, setPreset] = useState<PresetKey>("password-20");
  const [entries, setEntries] = useState<GeneratedEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [setupMode, setSetupMode] = useState<"cli-missing" | "consent-required" | null>(null);
  const [cliPath, setCliPath] = useState<string | undefined>();
  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const generate = useCallback(async (selectedPreset: PresetKey) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setEntries([]);
    setSetupMode(null);
    setErrorMessage(null);

    try {
      const created = createNordPassClient();
      if (requestId !== requestIdRef.current) {
        return;
      }
      setCliPath(created.cliPath);

      let values: string[];
      let kind: "Password" | "Passphrase" = "Password";

      if (selectedPreset === "password-20") {
        values = await created.client.generatePassword(
          { length: 20, uppercase: true, digits: true, symbols: true, count: 6 },
          { signal: controller.signal },
        );
      } else if (selectedPreset === "password-32") {
        values = await created.client.generatePassword(
          { length: 32, uppercase: true, digits: true, symbols: true, count: 6 },
          { signal: controller.signal },
        );
      } else if (selectedPreset === "password-no-ambiguous") {
        values = await created.client.generatePassword(
          { length: 20, uppercase: true, digits: true, symbols: true, noAmbiguous: true, count: 6 },
          { signal: controller.signal },
        );
      } else if (selectedPreset === "passphrase-4") {
        kind = "Passphrase";
        values = await created.client.generatePassphrase(
          { words: 4, separator: "hyphen", capitalize: true, includeDigit: true, count: 6 },
          { signal: controller.signal },
        );
      } else {
        kind = "Passphrase";
        values = await created.client.generatePassphrase(
          { words: 6, separator: "hyphen", capitalize: true, includeDigit: true, count: 6 },
          { signal: controller.signal },
        );
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      setEntries(
        values.map((value, idx) => ({
          id: `${selectedPreset}-${idx}-${value.slice(0, 4)}`,
          value,
          kind,
        })),
      );
    } catch (error) {
      if (requestId !== requestIdRef.current || (error instanceof NordPassCliError && error.code === "ABORTED")) {
        return;
      }
      setEntries([]);
      if (error instanceof NordPassCliError && error.code === "CLI_NOT_FOUND") {
        setSetupMode("cli-missing");
      } else if (error instanceof NordPassCliError && error.code === "CONSENT_REQUIRED") {
        setSetupMode("consent-required");
      } else {
        const message = error instanceof Error ? error.message : String(error);
        setErrorMessage(message);
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to generate",
          message,
        });
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void generate(preset);
    return () => {
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [generate, preset]);

  if (setupMode) {
    return <SetupView mode={setupMode} cliPath={cliPath} onRetry={() => void generate(preset)} />;
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter generated passwords..."
      searchBarAccessory={
        <List.Dropdown tooltip="Generator preset" value={preset} onChange={(value) => setPreset(value as PresetKey)}>
          {PRESETS.map((item) => (
            <List.Dropdown.Item key={item.key} title={item.title} value={item.key} />
          ))}
        </List.Dropdown>
      }
    >
      {errorMessage ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not generate passwords"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void generate(preset)}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        entries.map((entry) => (
          <List.Item
            key={entry.id}
            icon={entry.kind === "Password" ? Icon.Key : Icon.Text}
            title={entry.value}
            accessories={[{ tag: `${entry.value.length} chars` }]}
            actions={
              <ActionPanel>
                <Action
                  title="Paste into Active App"
                  icon={Icon.TextCursor}
                  onAction={async () => {
                    await Clipboard.paste(entry.value);
                    await showHUD(`Pasted ${entry.kind}`);
                  }}
                />
                <Action
                  title="Copy to Clipboard"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy(entry.value, { concealed: true });
                    await showHUD(`Copied ${entry.kind}`);
                  }}
                />
                <Action
                  title="Regenerate"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => void generate(preset)}
                />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
