import { useEffect, useMemo, useRef, useState } from "react";
import { Cache } from "@raycast/api";
import { StartupPreviewCache } from "../browser/preview-cache";
import { BrowserService } from "../browser/service";
import type {
  BrowserOptions,
  DataSnapshot,
  SearchPage,
} from "../browser/service-types";
import type { BrowserId, SearchScope } from "../types";

export function useBrowserSearch(
  options: BrowserOptions,
  query: string,
  scope: SearchScope,
  browserId?: BrowserId,
  spaceId?: number,
) {
  const [snapshot, setSnapshot] = useState<DataSnapshot>();
  const [profileId, setProfileId] = useState<string>();
  const [page, setPage] = useState<
    SearchPage & { dataEpoch?: number; browserId?: BrowserId; spaceId?: number }
  >();
  const [error, setError] = useState<string>();
  const service = useMemo(
    () =>
      new BrowserService(
        setSnapshot,
        undefined,
        new StartupPreviewCache(
          new Cache({ namespace: "startup-preview-v1", capacity: 512 * 1024 }),
        ),
      ),
    [],
  );
  const sequence = useRef(0);
  const activeRequest = useRef<number | undefined>(undefined);
  const loadingMore = useRef<number | undefined>(undefined);

  useEffect(() => {
    void service.configure(options, profileId);
  }, [service, options, profileId]);
  // configure 自行隔离新旧读取。相同配置不会发布新版本，不能提前清空可用动作。
  useEffect(() => () => service.pause(), [service]);

  const request = useMemo(
    () => ({
      requestId: ++sequence.current,
      version: snapshot?.version ?? -1,
      query,
      scope,
      browserId,
      spaceId,
      offset: 0,
    }),
    [snapshot?.version, query, scope, browserId, spaceId],
  );
  // 同一轮加载中，后到的来源不先清空列表。动作仍通过原版本和请求号重新校验。
  const dataEpoch = snapshot?.dataEpoch;
  const current =
    page?.browserId === browserId &&
    page?.spaceId === spaceId &&
    (page?.version === request.version ||
      (dataEpoch !== undefined && page?.dataEpoch === dataEpoch && !error))
      ? page
      : undefined;

  // 只对输入防抖。浏览器、Space 和文件异步就绪时复用同一次输入的计时。
  const input = useMemo(() => ({ query, scope }), [query, scope]);
  const [readyInput, setReadyInput] = useState<typeof input>();
  useEffect(() => {
    if (!input.query) return;
    const timer = setTimeout(() => setReadyInput(input), 80);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    let live = true;
    service.cancel(request.requestId);
    setError(undefined);
    if (request.version < 0 || (input.query && readyInput !== input)) return;
    activeRequest.current = request.requestId;
    void service
      .search(request)
      .then((result) => {
        if (live && activeRequest.current === request.requestId)
          setPage({ ...result, dataEpoch, browserId, spaceId });
      })
      .catch((error: Error) => {
        if (
          live &&
          activeRequest.current === request.requestId &&
          error.message !== "STALE_RESULT"
        )
          setError("Search failed. Reopen the command to try again.");
      });
    return () => {
      live = false;
      activeRequest.current = undefined;
    };
  }, [service, request, input, readyInput, dataEpoch, browserId, spaceId]);

  const cancel = () => {
    activeRequest.current = undefined;
    service.cancel(++sequence.current);
  };
  const loadMore = async () => {
    if (
      !current ||
      current.results.length >= current.total ||
      activeRequest.current !== request.requestId ||
      current.requestId !== request.requestId ||
      loadingMore.current === request.requestId
    )
      return;
    loadingMore.current = request.requestId;
    try {
      const next = await service.search({
        ...request,
        offset: current.results.length,
      });
      if (activeRequest.current !== request.requestId) return;
      setPage((previous) =>
        previous?.requestId === next.requestId &&
        previous.results.length === next.offset &&
        previous.version === next.version
          ? {
              ...next,
              dataEpoch: previous.dataEpoch,
              browserId,
              spaceId,
              results: [...previous.results, ...next.results],
            }
          : previous,
      );
    } catch (error) {
      if (
        activeRequest.current === request.requestId &&
        (!(error instanceof Error) || error.message !== "STALE_RESULT")
      )
        setError(
          "Could not load more results. Reopen the command to try again.",
        );
    } finally {
      if (loadingMore.current === request.requestId)
        loadingMore.current = undefined;
    }
  };
  return {
    service,
    snapshot,
    page: current,
    error,
    cancel,
    loadMore,
    searching: current?.requestId !== request.requestId && !error,
    // 仅在新的浏览器配置写入成功后清空旧数据。configure 会重新加载所选来源。
    resetSelection: () => {
      cancel();
      setProfileId(undefined);
      setSnapshot(undefined);
      setPage(undefined);
      setError(undefined);
    },
    selectProfile: (id: string) => {
      if (id !== (snapshot?.profileId ?? profileId)) {
        cancel();
        setProfileId(id);
      }
    },
  };
}
