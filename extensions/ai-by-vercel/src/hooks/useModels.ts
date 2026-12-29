import { usePromise } from "@raycast/utils";
import { availableModels } from "../services/models";

export function useModels() {
  const { data, isLoading, error, revalidate } = usePromise(availableModels);
  return { ...data, isLoading, error, revalidate };
}
