import { useEffect, useState } from "react";
import { LocalStorage } from "@raycast/api";
import type { Repository } from "@/types";

const VISITED_REPOSITORIES_KEY = "VISITED_REPOSITORIES";
const VISITED_REPOSITORIES_LENGTH = 25;

async function loadVisitedRepositories() {
  const item = await LocalStorage.getItem<string>(VISITED_REPOSITORIES_KEY);
  if (item) {
    const parsed = JSON.parse(item);
    return parsed as Repository[];
  } else {
    return [];
  }
}

async function saveVisitedRepositories(repositories: Repository[]) {
  const data = JSON.stringify(repositories);
  await LocalStorage.setItem(VISITED_REPOSITORIES_KEY, data);
}

export function useVisitedRepositories() {
  const [repositories, setRepositories] = useState<Repository[]>();

  useEffect(() => {
    loadVisitedRepositories().then(setRepositories);
  }, []);

  function visitRepository(repository: Repository) {
    setRepositories((prev) => {
      const nextRepositories = [repository, ...(prev?.filter((item) => item.id !== repository.id) ?? [])].slice(
        0,
        VISITED_REPOSITORIES_LENGTH,
      );
      saveVisitedRepositories(nextRepositories);
      return nextRepositories;
    });
  }

  async function clearRepositories() {
    await LocalStorage.removeItem(VISITED_REPOSITORIES_KEY);
    setRepositories([]);
  }

  return { repositories, visitRepository, clearRepositories, isLoading: !repositories };
}
