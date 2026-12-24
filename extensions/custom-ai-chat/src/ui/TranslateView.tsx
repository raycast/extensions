import { Action, ActionPanel, Detail, getSelectedText, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadModelCatalog } from "../config/providers";
import { isAbortError } from "../lib/chat-completions";
import { generateTranslation } from "../lib/command-run";
import { loadCommands } from "../storage/commands";

interface CaptureState {
  status: "idle" | "capturing" | "captured" | "failed";
  text: string;
  error?: string;
}

export function TranslateView({ language }: { language?: string }) {
  const { pop } = useNavigation();
  const [answer, setAnswer] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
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
    setAnswer("");

    try {
      // 1. Capture selected text via the official API (F6: rejects when nothing selected).
      setCapture({ status: "capturing", text: "" });
      let selected: string;
      try {
        selected = await getSelectedText();
        setCapture({ status: "captured", text: selected });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setCapture({ status: "failed", text: "", error: message });
        await showFailureToast(error, { title: "No text selected" });
        return;
      }

      // 2. Read config.
      const config = store?.commands.find((c) => c.id === "translate");
      if (!config || config.kind !== "panel") {
        await showFailureToast(new Error("Translate config not found"), { title: "Cannot load Translate settings" });
        return;
      }

      // 3. Stream via the shared core (Auto falls back across models in order).
      const translation = await generateTranslation({
        command: config,
        catalog,
        selectedText: selected,
        language,
        signal: controller.signal,
        onText: setAnswer,
        onReset: () => setAnswer(""),
      });
      setAnswer(translation);
      await showToast({ style: Toast.Style.Success, title: "Translated" });
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        // A superseded run stays quiet; only an explicit Cancel reports cancellation.
        if (abortRef.current === controller) {
          await showToast({ style: Toast.Style.Success, title: "Translation cancelled" });
        }
      } else {
        await showFailureToast(error, { title: "Translation failed" });
      }
    } finally {
      if (abortRef.current === controller) {
        setIsGenerating(false);
        abortRef.current = null;
      }
    }
  }, [store, catalog, loadingStore, loadingCatalog, language]);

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

  let markdown = "";
  if (loadingStore || loadingCatalog) {
    markdown = "_Loading settings…_";
  } else if (capture.status === "captured" || capture.status === "capturing") {
    markdown = `## Selected text\n\n${capture.text || "_Capturing…_"}\n\n## Translation\n\n${answer || (isGenerating ? "_Translating…_" : "")}`;
  } else if (capture.status === "failed") {
    markdown = `## No text selected\n\nSelect text in an app, then run **AI Translate** again.\n\n\`\`\`\n${capture.error ?? ""}\n\`\`\``;
  }

  return (
    <Detail
      markdown={markdown}
      isLoading={loadingStore || loadingCatalog || capture.status === "capturing" || (isGenerating && !answer)}
      actions={
        <ActionPanel>
          {answer ? <Action.CopyToClipboard title="Copy Translation" content={answer} icon={Icon.Clipboard} /> : null}
          {isGenerating ? (
            <Action title="Cancel" icon={Icon.XMarkCircle} onAction={() => abortRef.current?.abort()} />
          ) : null}
          {!isGenerating ? <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void run()} /> : null}
          <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} />
        </ActionPanel>
      }
    />
  );
}
