import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { raycastStorage } from "../lib/storage/kv";
import { createUserTemplateStore } from "../lib/templates/custom";

export function useUserTemplates() {
  const store = useMemo(() => createUserTemplateStore(raycastStorage), []);
  const { data, isLoading, mutate } = usePromise(() => store.read());
  return { templates: data ?? [], isLoading, store, mutate };
}
