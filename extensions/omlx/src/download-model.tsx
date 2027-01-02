import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchHfRepoInfo,
  fetchRecommendedModels,
  fetchServerStatus,
  formatBytes,
  getDashboardUrl,
  ggufDownloadOptions,
  isOmlxInstalled,
  isServerRunning,
  notifyIfUpdateAvailable,
  searchHfModels,
  searchMsModels,
  startHfDownload,
  startMsDownload,
  supportsHfGguf,
  type HfModelFormat,
  type HfRepoInfo,
  type HfSearchResult,
  type RecommendedModels,
} from "./lib/omlx";

type ViewState = "idle" | "loading" | "not-installed" | "offline" | "ready";
type Source = "huggingface" | "modelscope";

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

const SOURCE_CONFIG = {
  huggingface: {
    search: searchHfModels,
    download: startHfDownload,
    placeholder: "Search models on HuggingFace...",
    idleTitle: "Search for Models on HuggingFace",
    browserUrl: (id: string) => `https://huggingface.co/${id}`,
    browserTitle: "Open on HuggingFace",
  },
  modelscope: {
    search: searchMsModels,
    download: startMsDownload,
    placeholder: "Search models on ModelScope...",
    idleTitle: "Search for Models on ModelScope",
    browserUrl: (id: string) => `https://modelscope.cn/models/${id}`,
    browserTitle: "Open on ModelScope",
  },
} as const;

export default function DownloadModel() {
  const [results, setResults] = useState<HfSearchResult[]>([]);
  const [recommended, setRecommended] = useState<RecommendedModels | null>(
    null,
  );
  const [viewState, setViewState] = useState<ViewState>("idle");
  const [source, setSource] = useState<Source>("huggingface");
  const [format, setFormat] = useState<HfModelFormat>("mlx");
  const formatRef = useRef<HfModelFormat>("mlx");
  const [supportsGguf, setSupportsGguf] = useState<boolean>();
  const recommendationsGenRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryRef = useRef("");
  // Monotonic search generation: only the latest search may update state.
  // Prevents a slow earlier request (older query, other source, other
  // filter) from overwriting the results of a newer one.
  const searchGenRef = useRef(0);
  // Monotonic initialization generation: only the latest availability
  // check may set server state, independently of search generations.
  const initGenRef = useRef(0);
  // Successful server responses are availability evidence; typing, source
  // changes, and failed searches are not. Keep this separate from search
  // generations so an older health failure cannot discard newer success.
  const searchSuccessRef = useRef(0);

  useEffect(() => {
    return () => {
      // Invalidate any in-flight request and pending debounce on unmount.
      searchGenRef.current += 1;
      initGenRef.current += 1;
      recommendationsGenRef.current += 1;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const loadRecommendations = useCallback((nextFormat: HfModelFormat) => {
    const generation = ++recommendationsGenRef.current;
    fetchRecommendedModels(nextFormat)
      .then((models) => {
        if (generation === recommendationsGenRef.current)
          setRecommended(models);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const initGeneration = ++initGenRef.current;
    const searchGeneration = searchGenRef.current;
    const searchSuccess = searchSuccessRef.current;
    (async () => {
      if (!isOmlxInstalled()) {
        if (active && initGeneration === initGenRef.current) {
          setViewState("not-installed");
        }
        return;
      }
      const running = await isServerRunning();
      if (!active || initGeneration !== initGenRef.current) return;
      if (!running) {
        // A successful search (including empty results) since this check
        // started is newer server evidence. Otherwise invalidate pending
        // searches and awaiting failure toasts, regardless of user edits.
        if (searchSuccessRef.current !== searchSuccess) return;
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        searchGenRef.current += 1;
        setResults([]);
        setViewState("offline");
        return;
      }
      // A late online result must not replace a search the user already
      // started while the check was in flight.
      if (searchGeneration === searchGenRef.current) {
        setViewState("idle");
      }
      notifyIfUpdateAvailable();
      loadRecommendations(formatRef.current);
      fetchServerStatus()
        .then(({ version }) => {
          if (active) setSupportsGguf(supportsHfGguf(version));
        })
        .catch(() => {});
    })();
    return () => {
      active = false;
    };
  }, [loadRecommendations]);

  const doSearch = useCallback(
    (text: string, src: Source, modelFormat: HfModelFormat) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      searchGenRef.current += 1;
      const generation = searchGenRef.current;
      const availabilityGeneration = initGenRef.current;

      if (!text.trim()) {
        setResults([]);
        setViewState("idle");
        return;
      }

      setViewState("loading");
      timerRef.current = setTimeout(async () => {
        try {
          const models = await SOURCE_CONFIG[src].search(
            text.trim(),
            20,
            modelFormat,
          );
          if (availabilityGeneration !== initGenRef.current) return;
          // Even a superseded query proves server availability. Record that
          // independently, without letting its stale results overwrite the UI.
          searchSuccessRef.current += 1;
          if (generation !== searchGenRef.current) return;
          setResults(models);
          setViewState("ready");
        } catch (error) {
          if (generation !== searchGenRef.current) return;
          await showToast({
            style: Toast.Style.Failure,
            title: "Search failed",
            message: error instanceof Error ? error.message : "Unknown error",
          });
          if (generation !== searchGenRef.current) return;
          setViewState("ready");
        }
      }, 300);
    },
    [],
  );

  const onSearchTextChange = useCallback(
    (text: string) => {
      queryRef.current = text;
      doSearch(text, source, format);
    },
    [source, format, doSearch],
  );

  const onCatalogChange = (catalog: string) => {
    const nextSource = catalog === "modelscope" ? "modelscope" : "huggingface";
    const nextFormat =
      nextSource === "modelscope" ? format : (catalog as HfModelFormat);
    if (nextFormat !== format) {
      formatRef.current = nextFormat;
      setFormat(nextFormat);
      setRecommended(null);
      loadRecommendations(nextFormat);
    }
    setSource(nextSource);
    setResults([]);
    doSearch(queryRef.current, nextSource, nextFormat);
  };

  const config = SOURCE_CONFIG[source];

  if (viewState === "not-installed") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="oMLX Not Found"
          description="Install oMLX from omlx.com, then launch it once."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Download oMLX"
                url="https://omlx.com"
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (viewState === "offline") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.XMarkCircle}
          title="oMLX Server Offline"
          description="Start the server with Start/Stop Server."
        />
      </List>
    );
  }

  return (
    <List
      isLoading={viewState === "loading"}
      onSearchTextChange={onSearchTextChange}
      searchBarPlaceholder={config.placeholder}
      throttle
      searchBarAccessory={
        <List.Dropdown
          tooltip="Model Source and Format"
          value={source === "huggingface" ? format : source}
          onChange={onCatalogChange}
        >
          <List.Dropdown.Item title="Hugging Face: MLX" value="mlx" />
          {supportsGguf && (
            <List.Dropdown.Item title="Hugging Face: GGUF" value="gguf" />
          )}
          <List.Dropdown.Item title="Hugging Face: All Formats" value="all" />
          <List.Dropdown.Item title="ModelScope" value="modelscope" />
        </List.Dropdown>
      }
    >
      {viewState === "ready" && results.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Models Found"
          description="Try a different search query."
        />
      )}
      {viewState === "idle" && results.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={config.idleTitle}
          description="Type a query to find models available for download."
          actions={
            source === "huggingface" && recommended ? (
              <ActionPanel>
                <Action
                  title="View Trending Models"
                  icon={Icon.Star}
                  onAction={() => {
                    setResults(recommended.trending);
                    setViewState("ready");
                  }}
                />
                <Action
                  title="View Popular Models"
                  icon={Icon.Heart}
                  onAction={() => {
                    setResults(recommended.popular);
                    setViewState("ready");
                  }}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {results.map((model) => (
        <ModelListItem
          key={`${source}:${model.repo_id}`}
          model={model}
          config={config}
          filePicker={
            source === "huggingface" &&
            supportsGguf === true &&
            format !== "mlx"
          }
          ggufOnly={format === "gguf"}
          useDashboard={
            source === "huggingface" &&
            format === "all" &&
            supportsGguf === undefined
          }
        />
      ))}
    </List>
  );
}

function ModelListItem({
  model,
  config,
  filePicker,
  ggufOnly,
  useDashboard,
}: {
  model: HfSearchResult;
  config: (typeof SOURCE_CONFIG)[Source];
  filePicker: boolean;
  ggufOnly: boolean;
  useDashboard: boolean;
}) {
  return (
    <List.Item
      title={model.repo_id}
      keywords={[model.repo_id, model.params_formatted]}
      accessories={[
        ...(model.params_formatted ? [{ tag: model.params_formatted }] : []),
        ...(model.size_formatted ? [{ tag: model.size_formatted }] : []),
        {
          tag: {
            value: `${formatCount(model.downloads)} ↓`,
            color: Color.SecondaryText,
          },
        },
      ]}
      actions={
        <ActionPanel>
          {useDashboard ? (
            <Action.OpenInBrowser
              title="Open Web Dashboard"
              url={getDashboardUrl()}
            />
          ) : filePicker ? (
            <Action.Push
              title="Choose Download"
              icon={Icon.Download}
              target={
                <HfFilePicker repoId={model.repo_id} ggufOnly={ggufOnly} />
              }
            />
          ) : (
            <DownloadAction onDownload={() => config.download(model.repo_id)} />
          )}
          <Action.OpenInBrowser
            title={config.browserTitle}
            url={config.browserUrl(model.repo_id)}
          />
          <Action.CopyToClipboard
            title="Copy Model Id"
            content={model.repo_id}
          />
        </ActionPanel>
      }
    />
  );
}

function DownloadAction({
  onDownload,
}: {
  onDownload: () => Promise<unknown>;
}) {
  return (
    <Action
      title="Download"
      icon={Icon.Download}
      onAction={async () => {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Starting download...",
        });
        try {
          await onDownload();
          toast.style = Toast.Style.Success;
          toast.title = "Download started";
          toast.message = "Open Manage Downloads to track progress";
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = "Download failed";
          toast.message =
            error instanceof Error ? error.message : "Unknown error";
        }
      }}
    />
  );
}

function HfFilePicker({
  repoId,
  ggufOnly,
}: {
  repoId: string;
  ggufOnly: boolean;
}) {
  const [info, setInfo] = useState<HfRepoInfo>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    fetchHfRepoInfo(repoId).then(
      (result) => {
        if (active) setInfo(result);
      },
      (reason: Error) => {
        if (active) setError(reason.message);
      },
    );
    return () => {
      active = false;
    };
  }, [repoId]);

  const options =
    info && !info.unsupported_reason ? ggufDownloadOptions(info.files) : [];
  const canDownloadCheckpoint =
    !ggufOnly && info?.layout === "safetensors" && !info.unsupported_reason;
  const dashboardAction = (
    <Action.OpenInBrowser title="Open Web Dashboard" url={getDashboardUrl()} />
  );
  return (
    <List
      navigationTitle={repoId}
      isLoading={!info && !error}
      searchBarPlaceholder="Filter download options..."
    >
      {(error || (info && !canDownloadCheckpoint && options.length === 0)) && (
        <List.EmptyView
          title={
            error
              ? "Could Not List Model Files"
              : "No Supported Download Options"
          }
          description={
            error ??
            info?.unsupported_reason ??
            "Try the oMLX dashboard for other downloads."
          }
          actions={<ActionPanel>{dashboardAction}</ActionPanel>}
        />
      )}
      {canDownloadCheckpoint && (
        <List.Item
          title="Safetensors Checkpoint"
          actions={
            <ActionPanel>
              <DownloadAction onDownload={() => startHfDownload(repoId)} />
            </ActionPanel>
          }
        />
      )}
      {options.map((option) => (
        <List.Item
          key={option.name}
          title={option.name}
          subtitle={
            option.hasProjector ? "Includes vision projector" : undefined
          }
          accessories={[
            ...(option.size > 0 ? [{ text: formatBytes(option.size) }] : []),
            ...(option.paths.length === 0 ? [{ tag: "Downloaded" }] : []),
          ]}
          actions={
            <ActionPanel>
              {option.paths.length > 0 && (
                <DownloadAction
                  onDownload={() => startHfDownload(repoId, option.paths)}
                />
              )}
              {dashboardAction}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
