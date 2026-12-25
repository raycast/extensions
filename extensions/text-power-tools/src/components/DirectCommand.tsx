import { Clipboard, Detail, LaunchType, getSelectedText, launchCommand, showHUD } from "@raycast/api";
import { useEffect, useState } from "react";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { ResultView } from "./ResultView";
import { executeCommandDefinition, pasteResultPreservingClipboard } from "./executor";
import { getDirectCommandAction } from "./settings";

interface DirectCommandProps {
  command: CommandDefinition;
  inlineArguments?: Record<string, string>;
}

function buildEffectiveParams(
  definition: CommandDefinition,
  inlineArgs: Record<string, string> | undefined,
): { params: Record<string, string>; hasAllRequired: boolean } {
  const defs = definition.parameters ?? [];
  const params: Record<string, string> = {};
  let hasAllRequired = true;

  for (const p of defs) {
    const raw = inlineArgs?.[p.name];
    const hasInlineValue = raw !== undefined && raw !== "";
    const value = hasInlineValue ? raw : (p.defaultValue ?? "");
    params[p.name] = value;
    if ((p.required && value === "") || (p.requireInlineSelection && !hasInlineValue)) {
      hasAllRequired = false;
    }
  }

  return { params, hasAllRequired };
}

export function DirectCommand({ command, inlineArguments }: DirectCommandProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [inputText, setInputText] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [lastParams, setLastParams] = useState<Record<string, string>>({});
  const [showForm, setShowForm] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const clip = (await Clipboard.readText()) ?? "";
      let initial = clip;
      try {
        const selected = await getSelectedText();
        if (selected) {
          initial = selected;
        }
      } catch {
        // No selection available; fall back to clipboard
      }

      if (cancelled) {
        return;
      }

      setClipboardText(clip);
      setInputText(initial);

      const hasParams = (command.parameters?.length ?? 0) > 0;
      const { params, hasAllRequired } = buildEffectiveParams(command, inlineArguments);
      setLastParams(params);
      const shouldRunDirectly = !hasParams || hasAllRequired;

      if (shouldRunDirectly) {
        try {
          const action = getDirectCommandAction();
          const res = await executeCommandDefinition(command, params, initial, clip, {
            useHUD: true,
            recordHistory: true,
          });
          if (cancelled) {
            return;
          }
          if (res && action === "paste" && command.kind !== "clearHistory" && command.kind !== "setSlot") {
            await pasteResultPreservingClipboard(res);
            await showHUD(res.message ?? `Pasted: ${command.title}`);
          } else {
            setResult(res);
          }
        } catch (err) {
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : String(err));
          }
        }
      } else {
        setShowForm(true);
      }
      if (!cancelled) {
        setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [command.id]);

  if (isLoading) {
    return <Detail isLoading markdown={`Running **${command.title}**...`} />;
  }

  if (errorMessage) {
    return <Detail markdown={`### Error running ${command.title}\n\n${errorMessage}`} />;
  }

  const handleUseAsInput = async (text: string) => {
    await launchCommand({
      name: "index",
      type: LaunchType.UserInitiated,
      context: { initialInput: text },
    });
  };

  if (result !== null && !showForm) {
    const hasParams = (command.parameters?.length ?? 0) > 0;
    return (
      <ResultView
        command={command}
        result={result}
        input={command.kind === "generate" ? undefined : inputText}
        onUseAsInput={handleUseAsInput}
        onChangeParameters={hasParams ? () => setShowForm(true) : undefined}
      />
    );
  }

  return (
    <ParameterForm
      command={command}
      initialInput={inputText}
      initialParams={lastParams}
      onExecute={(params, override) =>
        executeCommandDefinition(command, params, override ?? inputText, clipboardText, { useHUD: false })
      }
      onUseAsInput={handleUseAsInput}
    />
  );
}
