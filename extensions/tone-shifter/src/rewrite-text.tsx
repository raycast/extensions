import {
  Action, ActionPanel, Clipboard, Color, Detail, Form, Icon, Keyboard, LaunchProps, PopToRootType,
  Toast, closeMainWindow, environment, getPreferenceValues, getSelectedText,
  openExtensionPreferences, showToast,
} from "@raycast/api";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createProvider } from "./providers";
import { ExtensionPreferences, MAX_INPUT_CHARACTERS, MAX_INSTRUCTION_CHARACTERS, ProviderSettingsError } from "./providers/types";
import { literalText, measure, preview } from "./preview";

const tones = {
  professional: { title: "Professional", instruction: "Use a clear, polished, professional tone." },
  friendly: {
    title: "Friendly",
    instruction: "Make the text warm, positive and approachable. Soften cold, harsh or angry wording.",
  },
  casual: { title: "Casual", instruction: "Use relaxed, natural, conversational language." },
  direct: {
    title: "Direct",
    instruction: "Be concise and direct. Cut filler and hedging, but keep every request and who it is addressed to.",
  },
  polite: {
    title: "Polite",
    instruction: "Make the text polite and respectful. Replace angry, blunt, sarcastic or accusatory wording with courteous phrasing, and turn demands into requests.",
  },
  academic: {
    title: "Academic",
    instruction: "Use a precise, formal academic register. Avoid slang and contractions, but do not use inflated or archaic words.",
  },
  custom: { title: "Custom Instruction", instruction: "" },
};

type Tone = keyof typeof tones;
type View = "reading" | "editing" | "rewriting" | "preview";

function isTone(value: string): value is Tone {
  return Object.hasOwn(tones, value);
}

function ExitAction() {
  return (
    <Action
      title="Close Without Pasting"
      icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
      onAction={() => closeMainWindow({ clearRootSearch: true, popToRootType: PopToRootType.Immediate })}
    />
  );
}

function limitError(value: string, limit: number) {
  if (value.length <= limit) return undefined;
  return `${value.length.toLocaleString()} / ${limit.toLocaleString()} UTF-16 units. Shorten by ${(value.length - limit).toLocaleString()} before sending.`;
}

export default function Command(props: LaunchProps<{ arguments: { instruction?: string } }>) {
  const initialTone = isTone(environment.commandName) ? environment.commandName : "professional";
  const initialInstruction = props.arguments?.instruction?.trim() ?? "";
  const [tone, setTone] = useState<Tone>(initialTone);
  const [custom, setCustom] = useState(initialInstruction);
  const [text, setText] = useState("");
  const [output, setOutput] = useState("");
  const [view, setView] = useState<View>("reading");
  const [notice, setNotice] = useState("");
  const [settingsFirst, setSettingsFirst] = useState(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const title = tones[tone].title;
  const result = useMemo(() => view === "preview" ? preview(text, output) : null, [view, text, output]);
  const loadingMessage = useMemo(() => {
    if (view === "rewriting") {
      const stats = measure(text);
      return `## Rewriting · ${title}\n\n${stats.words.toLocaleString()} words · ${stats.characters.toLocaleString()} characters`;
    }
    return "Reading selection…";
  }, [view, text, title]);
  const active = useRef(false);
  const busy = useRef(false);

  async function rewrite(source: string, preset: Tone, instruction: string) {
    if (busy.current) return;
    busy.current = true;
    setView("rewriting");
    setNotice("");
    setSettingsFirst(false);
    setPasteFailed(false);
    try {
      const provider = createProvider(getPreferenceValues<ExtensionPreferences>());
      const result = await provider.rewrite({
        text: source,
        instruction: preset === "custom" ? instruction.trim() : tones[preset].instruction,
      });
      if (!active.current) return;
      setOutput(result);
      setView("preview");
    } catch (error) {
      if (!active.current) return;
      setView("editing");
      setSettingsFirst(error instanceof ProviderSettingsError);
      setNotice(error instanceof Error ? error.message : "Could not rewrite the text. Check provider settings.");
    } finally {
      busy.current = false;
    }
  }

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    async function start() {
      let selection: string;
      try {
        selection = await getSelectedText();
      } catch {
        if (cancelled) return;
        setNotice(process.platform === "darwin"
          ? "Could not read the selection. Check Accessibility permissions or enter text manually."
          : "Could not read the selection. Copy the text from the source app and paste it below.");
        setView("editing");
        return;
      }
      if (cancelled) return;
      if (!selection.trim()) {
        setNotice("No selection found. Type or paste the text to rewrite.");
        setView("editing");
        return;
      }
      setText(selection);
      if (initialTone === "custom" && !initialInstruction) {
        setView("editing");
        return;
      }
      await rewrite(selection, initialTone, initialInstruction);
    }
    void start();
    return () => {
      cancelled = true;
      active.current = false;
    };
  }, [initialTone, initialInstruction]);

  if (view === "editing") {
    const textError = limitError(text, MAX_INPUT_CHARACTERS);
    const customError = tone === "custom" ? limitError(custom, MAX_INSTRUCTION_CHARACTERS) : undefined;
    const settings = <Action title="Provider Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />;
    function edited() {
      setNotice("");
      setSettingsFirst(false);
    }
    return (
      <Form
        navigationTitle="Edit Rewrite"
        actions={
          <ActionPanel>
            {settingsFirst && settings}
            {!textError && !customError && (
              <Action.SubmitForm title={notice && text.trim() ? "Retry Rewrite" : "Rewrite Text"}
                icon={`${tone}.png`} onSubmit={() => rewrite(text, tone, custom)} />
            )}
            {!settingsFirst && settings}
            <ExitAction />
          </ActionPanel>
        }
      >
        {notice && !textError && !customError && <Form.Description text={notice} />}
        <Form.TextArea id="text" title="Original" value={text} error={textError}
          onChange={(value) => { edited(); setText(value); }} placeholder="Enter text to rewrite" />
        <Form.Dropdown id="tone" title="Tone" value={tone} onChange={(key) => { if (isTone(key)) { edited(); setTone(key); } }}>
          {Object.entries(tones).map(([key, item]) => (
            <Form.Dropdown.Item key={key} value={key} title={item.title} icon={`${key}.png`} />
          ))}
        </Form.Dropdown>
        {tone === "custom" && (
          <Form.TextArea id="instruction" title="Instruction" value={custom} error={customError}
            onChange={(value) => { edited(); setCustom(value); }} />
        )}
      </Form>
    );
  }

  if (!result) {
    return (
      <Detail
        isLoading
        navigationTitle={title}
        markdown={loadingMessage}
        actions={<ActionPanel><ExitAction /></ActionPanel>}
      />
    );
  }

  const copy = <Action.CopyToClipboard content={output} shortcut={Keyboard.Shortcut.Common.Copy} />;
  return (
    <Detail
      navigationTitle={`Tone Shifter  ·  ${title}`}
      markdown={pasteFailed ? `**Could not paste. Copy the result instead.**\n\n${result.markdown}` : result.markdown}
      metadata={result.compact ? undefined : (
        <Detail.Metadata>
          <Detail.Metadata.Label title="Tone" icon={`${tone}.png`} text={title} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Words" text={result.wordCount} />
          <Detail.Metadata.Label title="Characters" text={result.characterCount} />
        </Detail.Metadata>
      )}
      actions={
        <ActionPanel>
          {pasteFailed && copy}
          <Action
            title="Paste Over Selection"
            icon={{ source: Icon.ArrowRight, tintColor: Color.Green }}
            onAction={async () => {
              try {
                await Clipboard.paste(output);
              } catch {
                setPasteFailed(true);
                await showToast({ style: Toast.Style.Failure, title: "Could Not Paste — Try Copy Instead" });
              }
            }}
          />
          {!pasteFailed && copy}
          <Action title="Edit Text or Tone" icon={{ source: Icon.Pencil, tintColor: Color.Orange }}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={() => setView("editing")} />
          <Action.Push title="View Original" icon={Icon.Document}
            target={<Detail navigationTitle="Original Text" markdown={literalText(text)} />} />
          <ExitAction />
        </ActionPanel>
      }
    />
  );
}
