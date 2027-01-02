import { Toast, showToast } from "@raycast/api";
import type { Sandbox } from "@daytona/sdk/v2";
import { useCallback, useEffect, useState } from "react";
import { createDaytonaClient, getDaytonaErrorMessage } from "./daytona-client";
import { isComingUp } from "./sandbox-lifecycle";

const SANDBOXES_PAGE_SIZE = 100;
const MAX_SANDBOX_LIST_PAGES = 20;
const POLL_INTERVAL_MS = 3000;
const MAX_POLLED_SANDBOXES = 20;

function isChanging(sandbox: Sandbox): boolean {
  return isComingUp(sandbox) || ["stopping", "pausing", "destroying"].includes(sandbox.state);
}

export function useSandboxList() {
  const [sandboxes, setSandboxes] = useState<Sandbox[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);

  const loadSandboxes = useCallback(async () => {
    setIsLoading(true);
    setLoadingError(null);

    try {
      const allSandboxes: Sandbox[] = [];
      const maxSandboxes = MAX_SANDBOX_LIST_PAGES * SANDBOXES_PAGE_SIZE;

      for await (const sandbox of createDaytonaClient().iter({ limit: SANDBOXES_PAGE_SIZE })) {
        allSandboxes.push(sandbox);

        if (allSandboxes.length >= maxSandboxes) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Sandbox list may be incomplete",
            message: `Showing first ${allSandboxes.length} sandboxes. Refine pagination if needed.`,
          });
          break;
        }
      }

      setSandboxes(allSandboxes);
    } catch (error) {
      setLoadingError(getDaytonaErrorMessage(error));
      setSandboxes([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Shows the result of an action at once. The list from Daytona can be a few seconds behind.
  const updateSandbox = useCallback((updated: Sandbox) => {
    setSandboxes((current) =>
      current
        .map((sandbox) => (sandbox.id === updated.id ? updated : sandbox))
        .filter((sandbox) => sandbox.state !== "destroyed"),
    );
  }, []);

  useEffect(() => {
    loadSandboxes();
  }, [loadSandboxes]);

  // Follow sandboxes that are changing, such as those waiting for free capacity, until they settle.
  useEffect(() => {
    const changing = sandboxes.filter(isChanging).slice(0, MAX_POLLED_SANDBOXES);
    if (changing.length === 0) return;

    const timer = setTimeout(async () => {
      await Promise.allSettled(changing.map((sandbox) => sandbox.refreshData()));
      setSandboxes((current) => current.filter((sandbox) => sandbox.state !== "destroyed"));
    }, POLL_INTERVAL_MS);

    return () => clearTimeout(timer);
  }, [sandboxes]);

  return { sandboxes, isLoading, loadingError, loadSandboxes, updateSandbox };
}
