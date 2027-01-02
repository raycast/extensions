import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef } from "react";
import { showFailure } from "./feedback";
import { Command, downloadURL, lull, LullNotInstalledError, Status } from "./lull";

// usePromise shows a generic toast by default. These views render Failure instead.
export const inlineError = { onError: (error: Error) => console.error(error) };

export function Failure({
  error,
  retry,
  navigationTitle,
}: {
  error: Error;
  retry: () => void;
  navigationTitle?: string;
}) {
  const missing = error instanceof LullNotInstalledError;
  return (
    <Detail
      navigationTitle={navigationTitle}
      markdown={
        missing
          ? "# Install Lull\n\nDownload Lull, move it to Applications, and open it once. Then choose **Try Again**."
          : `# Couldn’t Connect to Lull\n\n${error.message}`
      }
      actions={
        <ActionPanel>
          {missing && <Action.OpenInBrowser title="Open Download Page" icon={Icon.Download} url={downloadURL} />}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
          {!missing && <Action.OpenInBrowser title="Check for Updates" icon={Icon.Download} url={downloadURL} />}
        </ActionPanel>
      }
    />
  );
}

export type Run = (...args: Command) => Promise<Status | undefined>;

export function RefreshAction({ refresh }: { refresh: () => void }) {
  return (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
}

export function useStatus(live = false) {
  const { data: status, error, revalidate, mutate } = usePromise(() => lull("status"), [], inlineError);
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!busy.current) await revalidate();
  }, [revalidate]);

  useEffect(() => {
    if (!live || error || !status) return;
    let stopped = false;
    async function poll() {
      await refresh();
      if (!stopped) timer = setTimeout(poll, 5000);
    }
    let timer = setTimeout(poll, 5000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [live, error, refresh, status]);

  const run: Run = async (...args) => {
    if (busy.current || !status) return;
    busy.current = true;
    try {
      // Invalidate any older read before writing, keeping the last status visible.
      const next = await mutate(lull(...args), {
        optimisticUpdate: (previous) => previous ?? status,
        shouldRevalidateAfter: false,
      });
      if (!mounted.current) return;
      await mutate(undefined, { optimisticUpdate: () => next, shouldRevalidateAfter: false });
      return next;
    } catch (e) {
      if (mounted.current) await showFailure(e);
    } finally {
      busy.current = false;
    }
  };

  return { status, error, run, refresh };
}
