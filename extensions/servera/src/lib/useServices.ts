import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { identity, listServices } from "./api";
import { isInProgress } from "./model";
import { showError, useReloadWhile } from "./ui";

/** Every service with what is known of its deployments, read again while one of them is on its way. */
export function useServices() {
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (identity: string) => {
      void identity; // only part of the cache's key
      return listServices(abortable.current?.signal);
    },
    [identity()],
    { abortable, onError: (error) => void showError("Cannot read the services", error) },
  );
  useReloadWhile(!!data?.some((s) => s.state.doing || s.deployments.some((d) => isInProgress(d.status))), revalidate);
  return { services: data ?? [], error, isLoading, reload: revalidate };
}
