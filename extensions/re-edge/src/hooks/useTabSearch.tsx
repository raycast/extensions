import { ReactNode, useCallback, useEffect, useState } from "react";
import { getOpenTabs } from "../actions";
import { NotInstalledError, UnknownError } from "../components";
import { SearchResult, Tab } from "../types/interfaces";
import { geNotInstalledMessage } from "../utils/messageUtils";

const getTabs = async (query?: string) => {
  let tabs = await getOpenTabs();

  if (query) {
    const q = query.toLowerCase();
    tabs = tabs.filter(
      (tab) => tab.title.toLowerCase().includes(q) || tab.urlWithoutScheme().toLowerCase().includes(q),
    );
  }
  return tabs;
};

export function useTabSearch(query?: string): SearchResult<Tab> {
  const [data, setData] = useState<Tab[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorView, setErrorView] = useState<ReactNode | undefined>();
  const [profile, setProfile] = useState<string>();

  const revalidate = useCallback((profileId: string) => {
    setProfile(profileId);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getTabs(query)
      .then((tabs) => {
        if (cancelled) return;
        setData(tabs);
        setIsLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof Error && e.message === geNotInstalledMessage()) {
          setErrorView(<NotInstalledError />);
        } else {
          console.error(e);
          setErrorView(<UnknownError />);
        }
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [query, profile]);

  return { data, isLoading, errorView, revalidate };
}
