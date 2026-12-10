import { environment, getPreferenceValues, LocalStorage } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { z } from "zod";
import { normalizeId } from "../azure/identity.ts";
import { configure, digest, UserError } from "../config.ts";
import { demoSnapshot } from "../demo.ts";

async function readFavorites(key: string) {
  const stored = await LocalStorage.getItem<string>(key);
  if (stored === undefined) {
    const repository = environment.isDevelopment && demoSnapshot?.reviews[0]?.repositoryId;
    return repository ? [normalizeId(repository)] : [];
  }
  const parsed = z.array(z.string().min(1)).safeParse(JSON.parse(stored));
  if (!parsed.success) throw new UserError("Saved favorite repositories could not be read.");
  return [...new Set(parsed.data.map(normalizeId))];
}

export function useFavoriteRepositories() {
  const queue = useRef(Promise.resolve());
  const [saving, setSaving] = useState(0);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const config = configure(getPreferenceValues<Preferences>());
      const key = `favorite-repositories:${digest(JSON.stringify([config.platform, config.hosts.core.toLowerCase()]))}`;
      return { key, favorites: await readFavorites(key) };
    },
    [],
    { onError: () => {} },
  );
  function toggle(id: string) {
    setSaving((count) => count + 1);
    const save = async () => {
      try {
        if (!data) throw new UserError("Wait for favorite repositories to load, then try again.");
        const key = normalizeId(id);
        const favorites = await readFavorites(data.key);
        const next = favorites.includes(key) ? favorites.filter((favorite) => favorite !== key) : [...favorites, key];
        await LocalStorage.setItem(data.key, JSON.stringify(next));
        await revalidate();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Save Favorite Repository" });
      } finally {
        setSaving((count) => count - 1);
      }
    };
    queue.current = queue.current.then(save, save);
    return queue.current;
  }
  return {
    favorites: data?.favorites ?? [],
    loading: isLoading || saving > 0,
    ready: Boolean(data) && !error,
    problem: error ? "Could not load favorite repositories. Try reopening this view." : undefined,
    toggle,
    reload: revalidate,
  };
}
