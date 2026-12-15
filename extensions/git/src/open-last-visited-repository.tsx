import { useMemo } from "react";
import { useRepositoriesList } from "./hooks/useRepositoriesList";
import OpenRepository from "./open-repository";
import ManageRepositories from "./manage-repositories";

/**
 * Command to open the last visited Git repository.
 */
export default function OpenLastVisitedRepository() {
  const { repositories: allRepositories, isLoading } = useRepositoriesList();

  // Recompute whenever the stored list changes. The first render only has the cached list,
  // so computing once would open a repository that was last visited in an earlier session.
  const lastVisitedRepository = useMemo(() => {
    const currentRepositories = allRepositories.filter((repo) => !repo.cloning);

    if (currentRepositories.length === 0) {
      return null;
    }

    // Sort by lastOpenedAt descending and get the first one
    return currentRepositories.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0];
  }, [allRepositories]);

  if (!lastVisitedRepository) {
    return <ManageRepositories />;
  }

  // The cached list can name a different repository than the stored one. Recording a visit for it
  // would move it to the top of the list, so the visit is only saved once the stored list is read.
  return <OpenRepository arguments={{ path: lastVisitedRepository.path, shouldSaveVisit: !isLoading }} />;
}
