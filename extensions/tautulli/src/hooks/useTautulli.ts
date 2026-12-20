import { useFetch } from "@raycast/utils";
import { useEffect } from "react";
import { StreamResponse, ServerInfoResponse } from "../types";
import { parseTautulliResponse, tautulliApi } from "../utils";

type Options = {
  /** Replaces the default failure toast. Widgets need this because they can't show a toast on their own. */
  onError?: (error: Error) => void;
};

export default function useTautulli({ onError }: Options = {}) {
  const { isLoading, data, error, revalidate } = useFetch(tautulliApi("get_activity"), {
    parseResponse: parseTautulliResponse<StreamResponse>,
    onError,
  });
  const { data: serverInfo, revalidate: revalidateServerInfo } = useFetch(tautulliApi("get_server_info"), {
    parseResponse: parseTautulliResponse<ServerInfoResponse>,
    onError,
  });
  const serverId = serverInfo?.response.data.pms_identifier;

  useEffect(() => {
    const refetchInterval = setInterval(() => {
      revalidate();
    }, 3000);

    return () => {
      clearInterval(refetchInterval);
    };
  }, [revalidate]);

  const reload = () => Promise.all([revalidate(), revalidateServerInfo()]);

  const sessions = data?.response.data?.sessions ?? [];

  return {
    isLoading,
    error,
    reload,
    serverId,
    sessions,
  };
}
