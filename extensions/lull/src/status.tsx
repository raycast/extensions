import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState<Error>();
  const busy = useRef(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    const current = ++revision.current;
    try {
      const next = await lull("status");
      if (revision.current === current) {
        setStatus(next);
        setError(undefined);
      }
    } catch (e) {
      if (revision.current === current) setError(e as Error);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      revision.current++;
    };
  }, [refresh]);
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
    if (busy.current) return;
    busy.current = true;
    const current = ++revision.current;
    try {
      const next = await lull(...args);
      if (revision.current !== current) return;
      setStatus(next);
      return next;
    } catch (e) {
      if (revision.current === current) await showFailure(e);
    } finally {
      busy.current = false;
    }
  };

  return { status, error, run, refresh };
}
