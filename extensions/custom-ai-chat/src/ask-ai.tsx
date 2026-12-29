import { Detail, Form, getSelectedText, LaunchProps } from "@raycast/api";
import { useEffect, useState } from "react";
import { loadCommandsSync } from "./storage/commands";
import { MainView } from "./ui/MainView";

type AskAiLaunchProps = LaunchProps<{ arguments: Arguments.AskAi; draftValues: Form.Values }>;

export default function Command(props: AskAiLaunchProps) {
  const argPrompt = props.arguments.prompt?.trim() ?? "";
  const settings = loadCommandsSync().commands.find((c) => c.kind === "conversation");

  // Only read the selection when the user both enabled it and passed a question (F6).
  // Plain Ask AI launches never auto-send or touch the selection.
  if (!argPrompt || settings?.includeSelection !== true) {
    return <MainView prompt={argPrompt} draftValues={props.draftValues} />;
  }
  return <SelectionAwareLaunch argPrompt={argPrompt} draftValues={props.draftValues} />;
}

/** Captures the selection before MainView mounts; selection is optional, never blocks. */
function SelectionAwareLaunch({ argPrompt, draftValues }: { argPrompt: string; draftValues?: Form.Values }) {
  const [prompt, setPrompt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let selected = "";
      try {
        selected = (await getSelectedText()).trim();
      } catch {
        // No selection is fine — just send the typed question.
      }
      if (cancelled) return;
      setPrompt(selected ? `${argPrompt}\n\nSelected text:\n${selected}` : argPrompt);
    })();
    return () => {
      cancelled = true;
    };
  }, [argPrompt]);

  if (prompt === null) return <Detail markdown="" isLoading />;
  return <MainView prompt={prompt} draftValues={draftValues} />;
}
