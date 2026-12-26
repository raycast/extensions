import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Detail,
  getFrontmostApplication,
  getSelectedText,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadModelCatalog } from "../config/providers";
import { isAbortError } from "../lib/chat-completions";
import { replaceSelectedText, SELECT_TEXT_HINT, SELECT_TEXT_TITLE } from "../lib/command-in-place";
import { generateCommandText } from "../lib/command-run";
import { loadCommands } from "../storage/commands";

interface CaptureState {
  status: "idle" | "capturing" | "captured" | "failed";
  text: string;
  appName?: string;
  error?: string;
}

export interface PromptCommandViewProps {
  /** Command id in commands.json. */
  commandId: string;
  /** Command title shown in the capture-failure hint. */
  commandTitle: string;
  /** Heading for the result section, e.g. "Translation" or "Summary". */
  resultHeading: string;
  /** Placeholder shown while streaming, e.g. "_Translating…_". */
  workingText: string;
  /** Success toast title, e.g. "Translated". */
  successTitle: string;
  /** HUD title after replacing the selected text via the Replace action. */
  replaceSuccessTitle: string;
  /** Optional target language override (Translate only). */
  language?: string;
}

/** Shared panel view for selected-text prompt commands: capture, stream, copy, cancel, retry. */
export function PromptCommandView({
  commandId,
  commandTitle,
  resultHeading,
  workingText,
  successTitle,
  replaceSuccessTitle,
  language,
}: PromptCommandViewProps) {
  const { pop } = useNavigation();
  const [answer, setAnswer] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [incompleteReason, setIncompleteReason] = useState<string | undefined>();
  const [capture, setCapture] = useState<CaptureState>({ status: "idle", text: "" });
  const abortRef = useRef<AbortController | null>(null);
  const hasRunRef = useRef(false);

  const { data: store, isLoading: loadingStore } = usePromise(loadCommands, []);
  const { data: catalog, isLoading: loadingCatalog } = usePromise(loadModelCatalog, []);

  const run = useCallback(async () => {
    if (loadingStore || loadingCatalog || !store || !catalog) return;

    // Abort any in-flight run before starting a new one, so two streams can never
    // write to the same answer or count usage twice. The controller owns the whole
    // run so an interrupted run cannot clear the newer run's state.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setIsCompleted(false);
    setIncompleteReason(undefined);
    setAnswer("");

    try {
      // 1. Capture selected text and app via the official API (F6: rejects when nothing selected).
      setCapture({ status: "capturing", text: "" });
      let selected: string;
      let appName: string | undefined;
      try {
        [selected, appName] = await Promise.all([
          getSelectedText(),
          getFrontmostApplication()
            .then((app) => app.name)
            .catch(() => undefined),
        ]);
        setCapture({ status: "captured", text: selected, appName });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setCapture({ status: "failed", text: "", error: message });
        await showFailureToast(error, { title: SELECT_TEXT_TITLE, message: SELECT_TEXT_HINT });
        return;
      }

      // 2. Read config.
      const config = store.commands.find((c) => c.id === commandId);
      if (!config || config.kind !== "panel") {
        await showFailureToast(new Error(`${commandTitle} config not found`), {
          title: `Cannot load ${commandTitle} settings`,
        });
        return;
      }

      // 3. Stream via the shared core (Auto falls back across models in order).
      const result = await generateCommandText({
        command: config,
        catalog,
        selectedText: selected,
        language,
        signal: controller.signal,
        onText: setAnswer,
        onReset: () => setAnswer(""),
      });
      setAnswer(result.text);
      if (result.incompleteReason) {
        // Show the partial result, but never offer replacement or auto-copy it.
        setIncompleteReason(result.incompleteReason);
        await showFailureToast(new Error(result.incompleteReason), { title: `${resultHeading} incomplete` });
        return;
      }
      setIsCompleted(true);
      if (config.autoCopyResult && result.text.trim()) {
        try {
          await Clipboard.copy(result.text);
        } catch (error) {
          await showFailureToast(error, { title: "Failed to copy result" });
        }
      }
      await showToast({ style: Toast.Style.Success, title: successTitle });
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        // A superseded run stays quiet; only an explicit Cancel reports cancellation.
        if (abortRef.current === controller) {
          setAnswer("");
          await showToast({ style: Toast.Style.Success, title: `${resultHeading} cancelled` });
        }
      } else {
        await showFailureToast(error, { title: `${resultHeading} failed` });
      }
    } finally {
      if (abortRef.current === controller) {
        setIsGenerating(false);
        abortRef.current = null;
      }
    }
  }, [store, catalog, loadingStore, loadingCatalog, commandId, commandTitle, resultHeading, successTitle, language]);

  // Auto-run once after config loads; Retry re-invokes run manually.
  useEffect(() => {
    if (!hasRunRef.current && !loadingStore && !loadingCatalog && store && catalog) {
      hasRunRef.current = true;
      void run();
    }
  }, [run, loadingStore, loadingCatalog, store, catalog]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const canReplace = Boolean(
    isCompleted &&
    answer &&
    !isGenerating &&
    capture.status === "captured" &&
    capture.appName &&
    capture.appName !== "Raycast",
  );

  const handleReplace = useCallback(async () => {
    if (!isCompleted || !answer || capture.status !== "captured" || !capture.appName || capture.appName === "Raycast") {
      return;
    }
    try {
      // Return focus to the source app before guarded write-back can re-read its selection.
      await closeMainWindow();
      await replaceSelectedText({
        original: capture.text,
        originalApp: capture.appName,
        replacement: answer,
        successTitle: replaceSuccessTitle,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not replace selected text" });
    }
  }, [isCompleted, answer, capture, replaceSuccessTitle]);

  const incompleteNote = incompleteReason ? `\n\n> _Response incomplete: ${incompleteReason}_` : "";
  let markdown = "";
  if (loadingStore || loadingCatalog) {
    markdown = "_Loading settings…_";
  } else if (capture.status === "captured" || capture.status === "capturing") {
    markdown = `## Selected text\n\n${capture.text || "_Capturing…_"}\n\n## ${resultHeading}\n\n${answer || (isGenerating ? workingText : "")}${incompleteNote}`;
  } else if (capture.status === "failed") {
    markdown = `## ${SELECT_TEXT_TITLE}\n\n${SELECT_TEXT_HINT}\n\n\`\`\`\n${capture.error ?? ""}\n\`\`\``;
  }

  return (
    <Detail
      markdown={markdown}
      isLoading={loadingStore || loadingCatalog || capture.status === "capturing" || (isGenerating && !answer)}
      actions={
        <ActionPanel>
          {answer && !isGenerating ? (
            <Action.CopyToClipboard title={`Copy ${resultHeading}`} content={answer} icon={Icon.Clipboard} />
          ) : null}
          {!isGenerating ? <Action title="Regenerate" icon={Icon.ArrowClockwise} onAction={() => void run()} /> : null}
          {canReplace ? (
            <Action title="Replace Selected Text" icon={Icon.Replace} onAction={() => void handleReplace()} />
          ) : null}
          {isGenerating ? (
            <Action title="Cancel" icon={Icon.XMarkCircle} onAction={() => abortRef.current?.abort()} />
          ) : null}
          <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} />
        </ActionPanel>
      }
    />
  );
}
