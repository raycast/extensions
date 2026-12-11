import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { ApiError } from "../lib/api/errors";
import { getAuthProvider } from "../lib/auth";

export function useWidgetData<T>(load: (subject: string) => Promise<T>, refreshMinutes: number) {
  const result = usePromise(
    async () => {
      const auth = getAuthProvider();
      const session = await auth.getCachedSession({ throwOnRefreshError: true });
      if (!session) return;

      const data = await load(session.subject);
      if ((await auth.getCachedSession({ throwOnRefreshError: true }))?.subject === session.subject) {
        return { data, subject: session.subject };
      }
    },
    [],
    { onError: () => {} },
  );
  const { revalidate } = result;
  useEffect(() => {
    const timer = setInterval(revalidate, refreshMinutes * 60_000);
    return () => clearInterval(timer);
  }, [revalidate, refreshMinutes]);

  const error = result.error;
  const needsSignIn = error instanceof ApiError ? error.isAuthFailure : !error && !result.data;
  const accessDenied = error instanceof ApiError && error.status === 403;
  return { ...result, needsSignIn, accessDenied };
}

export async function openWidgetCommand(name: string, context?: Record<string, unknown>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open iPF OS Command" });
  }
}
