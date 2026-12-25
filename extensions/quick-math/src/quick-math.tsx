import {
  Action,
  ActionPanel,
  type LaunchProps,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { setTimeout as delay } from "node:timers/promises";
import { useRef, useState } from "react";

import { copyPngToClipboard } from "./clipboard";
import { FormulaRenderError, renderPng, renderPreview } from "./render";

const PREVIEW_DEBOUNCE_MS = 500;

export default function QuickMathCommand({ arguments: args }: LaunchProps<{ arguments: Arguments.QuickMath }>) {
  const { renderer, preamble } = getPreferenceValues<Preferences.QuickMath>();
  const engine = renderer === "typst" ? "Typst" : "LaTeX";
  const [searchText, setSearchText] = useState(args.latex ?? "");
  const abortable = useRef<AbortController | null>(null);
  const lastPreview = useRef<Awaited<ReturnType<typeof renderPreview>>>(undefined);
  const {
    data: previewImage,
    error,
    isLoading,
  } = usePromise(
    async (formula: string, renderer: Preferences["renderer"], preamble: string) => {
      const signal = abortable.current?.signal;
      await delay(PREVIEW_DEBOUNCE_MS, undefined, { signal });
      return renderPreview(formula, { renderer, preamble }, signal);
    },
    [searchText, renderer, preamble],
    {
      abortable,
      onData: (image) => {
        lastPreview.current = image;
      },
      // Show preview errors inline instead of opening a toast on every edit.
      onError: () => undefined,
    }
  );
  const previewError = error && getErrorMessage(error);

  async function copyFormula() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Rendering ${engine}`,
    });

    try {
      const png = await renderPng(searchText, { renderer, preamble });
      await copyPngToClipboard(png);
      toast.style = Toast.Style.Success;
      toast.title = "Copied transparent PNG";
      await popToRoot();
      await showHUD("Copied transparent PNG to clipboard.");
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Could not render ${engine}`;
      toast.message = getErrorMessage(error);
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchText={searchText}
      searchBarPlaceholder={`Type a ${engine} formula`}
    >
      <List.EmptyView
        icon={previewImage ?? lastPreview.current}
        title={previewError ? "Preview not updated" : undefined}
        description={previewError}
        actions={
          <ActionPanel>
            <Action title="Copy as PNG" onAction={copyFormula} />
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

function getErrorMessage(error: unknown) {
  if (error instanceof FormulaRenderError) {
    return [error.message, error.detail].filter(Boolean).join(" ");
  }

  return error instanceof Error ? error.message : "An unexpected rendering error occurred.";
}
