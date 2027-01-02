import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { raycastStorage } from "../lib/storage/kv";
import { createTypeUsageStore, toggleFavorite, type TypeUsage } from "../lib/templates/usage";

export function useTypeUsage() {
  const store = useMemo(() => createTypeUsageStore(raycastStorage), []);
  const { data, isLoading, mutate } = usePromise(() => store.read());
  const usage: TypeUsage = data ?? { favorites: [], recents: [] };

  const apply = (change: (u: TypeUsage) => TypeUsage) =>
    mutate(store.update(change), { optimisticUpdate: (current) => change(current ?? usage) });

  return {
    usage,
    isLoading,
    toggleFavorite: (id: string) => apply((u) => toggleFavorite(u, id)),
    setDefaultType: (id: string) => apply((u) => ({ ...u, defaultType: id })),
  };
}
