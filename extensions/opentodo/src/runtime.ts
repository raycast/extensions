import { getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { cachedAccess } from "./access";
import { connect, type Settings } from "./client";

export const preferences = () => getPreferenceValues<Settings>();
export const client = () => connect(preferences(), cachedAccess);

export function useTasks() {
  return usePromise(
    async () => {
      const api = await client();
      const [account, tasks, projects] = await Promise.all([
        api.account(),
        api.tasks(),
        api.projects(),
      ]);
      return { origin: api.origin, account, tasks, projects };
    },
    [],
    { onError: () => {} },
  );
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed.";
