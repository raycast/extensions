import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { isAbortError, toUserMessage } from "../lib/errors";
import { buildMenuUrl, searchMenus } from "../lib/menus";
import {
  loadModelSettings,
  resolveEnabledModels,
  saveModelSettings,
  setLastUsedModel as updateLastUsedModel,
} from "../lib/model-settings";
import { raycastStore } from "../lib/raycast-storage";
import { getInitialListingModels, isPrimaryResultsLoading, shouldShowNoResultsEmptyView } from "../lib/search-state";
import { runModelSearches } from "../lib/search-stream";
import { FieldMeta, ModelConfig, OdooRecord } from "../lib/types";
import ConnectionGuard, { ConnectionContext } from "./ConnectionGuard";
import ModelSettingsView from "./ModelSettingsView";
import ProfileSwitcher from "./ProfileSwitcher";
import RecordList from "./RecordList";
import RecordListItem from "./RecordListItem";

const MIN_QUERY_LENGTH = 2;
const PER_MODEL_LIMIT = 5;

interface ModelResult {
  config: ModelConfig;
  records: OdooRecord[];
  failed: boolean;
  error?: unknown;
}

export default function SearchOdoo() {
  return <ConnectionGuard>{(context) => <SearchOdooContent key={context.profile.id} {...context} />}</ConnectionGuard>;
}

function SearchOdooContent({ profile, client, reload }: ConnectionContext) {
  const { push } = useNavigation();
  const [configs, setConfigs] = useState<ModelConfig[] | null>(null);
  const configsRef = useRef<ModelConfig[] | null>(null);
  configsRef.current = configs;
  const [lastUsedModel, setLastUsedModel] = useState<string | undefined>();
  const [searchText, setSearchText] = useState("");
  const [resultsByModel, setResultsByModel] = useState<Record<string, ModelResult>>({});
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState<unknown>();
  const [metaByModel, setMetaByModel] = useState<Record<string, Record<string, FieldMeta>>>({});
  const [retryToken, setRetryToken] = useState(0);
  const requestIdRef = useRef(0);

  const loadSettings = useCallback(async () => {
    const settings = await loadModelSettings(raycastStore);
    setConfigs(resolveEnabledModels(settings));
    setLastUsedModel(settings.lastUsedModel);
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const query = searchText.trim();
  const isQueryLongEnough = query.length >= MIN_QUERY_LENGTH;
  const modelsKey = configs?.map((config) => config.model).join(",") ?? "";

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setResultsByModel({});
    setResultsError(undefined);
    const currentConfigs = configsRef.current;
    if (!currentConfigs || query.length < MIN_QUERY_LENGTH) {
      setResultsLoading(false);
      return;
    }
    const controller = new AbortController();
    setResultsLoading(true);
    void runModelSearches({
      configs: currentConfigs,
      signal: controller.signal,
      search: (config, signal) => client.searchRecords<OdooRecord>(config, query, "all", PER_MODEL_LIMIT, signal),
      onResult: (outcome) => {
        if (requestIdRef.current !== requestId) {
          return;
        }
        setResultsByModel((previous) => ({
          ...previous,
          [outcome.config.model]: {
            config: outcome.config,
            records: outcome.records,
            failed: outcome.failed,
            error: outcome.error,
          },
        }));
      },
      onSettled: (summary) => {
        if (requestIdRef.current !== requestId) {
          return;
        }
        setResultsLoading(false);
        if (summary.total > 0 && summary.failed === summary.total && summary.firstError !== undefined) {
          setResultsError(summary.firstError);
        }
      },
    });
    return () => {
      controller.abort();
    };
  }, [query, profile.id, modelsKey, client, retryToken]);

  useEffect(() => {
    let active = true;
    setMetaByModel({});
    if (!isQueryLongEnough) {
      return;
    }
    const currentConfigs = configsRef.current;
    if (!currentConfigs) {
      return;
    }
    for (const config of currentConfigs) {
      void client
        .fieldsGet(config.model)
        .then((meta) => {
          if (!active) {
            return;
          }
          setMetaByModel((previous) => ({ ...previous, [config.model]: meta }));
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [isQueryLongEnough, profile.id, modelsKey, client]);

  const menusState = usePromise(
    async (profileId: string) => {
      const menus = await client.getMenus();
      return { profileId, menus };
    },
    [profile.id],
    { execute: isQueryLongEnough, onError: () => undefined },
  );

  const rememberModel = (model: string) => {
    void (async () => {
      const settings = await loadModelSettings(raycastStore);
      await saveModelSettings(raycastStore, updateLastUsedModel(settings, model));
      setLastUsedModel(model);
    })();
  };

  const openModel = (config: ModelConfig, initialQuery?: string) => {
    rememberModel(config.model);
    push(<RecordList config={config} initialQuery={initialQuery} pushed />);
  };

  const retry = () => {
    setRetryToken((value) => value + 1);
    void menusState.revalidate();
  };

  const handleSearchTextChange = (value: string) => {
    setSearchText(value);
  };

  const panelSections = (config?: ModelConfig) => (
    <>
      {config ? (
        <ActionPanel.Section>
          <Action
            title={`Search ${config.title}`}
            icon={Icon.MagnifyingGlass}
            onAction={() => openModel(config, isQueryLongEnough ? query : undefined)}
          />
        </ActionPanel.Section>
      ) : null}
      <ActionPanel.Section>
        <Action.Push
          title="Model Settings"
          icon={Icon.Gear}
          target={<ModelSettingsView onChanged={loadSettings} onProfilesChanged={reload} />}
        />
        <Action.Push title="Switch Profile" icon={Icon.Switch} target={<ProfileSwitcher onChanged={reload} />} />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </ActionPanel.Section>
    </>
  );

  const panelActions = (config?: ModelConfig) => <ActionPanel>{panelSections(config)}</ActionPanel>;

  const issueActions = (config?: ModelConfig) => (
    <ActionPanel>
      <ActionPanel.Section>
        <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={retry} />
      </ActionPanel.Section>
      {panelSections(config)}
    </ActionPanel>
  );

  const initialConfigs = configs ? getInitialListingModels(configs) : [];
  const orderedResults = (configs ?? [])
    .map((config) => resultsByModel[config.model])
    .filter((result): result is ModelResult => Boolean(result));
  const menuMatches =
    isQueryLongEnough && menusState.data?.profileId === profile.id ? searchMenus(menusState.data.menus, query, 5) : [];
  const primaryLoading = isPrimaryResultsLoading({ configsLoaded: configs !== null, resultsLoading });
  const menusLoading = isQueryLongEnough && menusState.isLoading;
  const error = resultsLoading ? undefined : resultsError;
  const hasError = Boolean(error && !isAbortError(error));
  const errorMessage = hasError ? toUserMessage(error) : undefined;
  const menuErrorMessage =
    isQueryLongEnough && menusState.error && !isAbortError(menusState.error)
      ? toUserMessage(menusState.error)
      : undefined;
  const hasQuery = query.length > 0;
  const tooShort = hasQuery && !isQueryLongEnough;
  const totalRecords = orderedResults.reduce((sum, result) => sum + result.records.length, 0);
  const totalMatches = totalRecords + menuMatches.length;
  const failedModels = orderedResults.filter((result) => result.failed);
  const issueCount = (hasError ? 1 : failedModels.length) + (menuErrorMessage ? 1 : 0);
  const showNoResults = shouldShowNoResultsEmptyView({
    queryReady: isQueryLongEnough,
    primaryLoading,
    menusLoading,
    totalMatches,
  });

  return (
    <List
      isLoading={primaryLoading}
      searchText={searchText}
      onSearchTextChange={handleSearchTextChange}
      throttle
      searchBarPlaceholder={
        configs && configs.length > 0
          ? `Search across ${configs.length} model${configs.length === 1 ? "" : "s"}...`
          : "Search across enabled models..."
      }
    >
      {!hasQuery && configs && initialConfigs.length > 0 ? (
        <List.Section
          title="Models"
          subtitle={`${initialConfigs.length} shortcuts · type to search ${configs.length} enabled`}
        >
          {initialConfigs.map((config) => (
            <List.Item
              key={config.model}
              icon={config.icon ?? Icon.List}
              title={config.title}
              subtitle={config.description}
              accessories={[
                { text: config.model },
                ...(config.model === lastUsedModel ? [{ tag: { value: "Recent", color: Color.Blue } }] : []),
              ]}
              actions={panelActions(config)}
            />
          ))}
        </List.Section>
      ) : null}

      {!hasQuery && configs && initialConfigs.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Type to search"
          description="Search across your enabled models."
          actions={panelActions()}
        />
      ) : null}

      {hasError && errorMessage && menuMatches.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errorMessage.title}
          description={
            menuErrorMessage ? `${errorMessage.message} Menus: ${menuErrorMessage.message}` : errorMessage.message
          }
          actions={issueActions()}
        />
      ) : null}

      {isQueryLongEnough && menuMatches.length > 0 ? (
        <List.Section
          title="Menus"
          subtitle={`${menuMatches.length} ${menuMatches.length === 1 ? "match" : "matches"}`}
        >
          {menuMatches.map((menu) => {
            const url = buildMenuUrl(profile.url, menu);
            return (
              <List.Item
                key={`menu-${menu.id}`}
                icon={Icon.AppWindow}
                title={menu.name}
                subtitle={menu.path}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.OpenInBrowser title="Open in Odoo" url={url} icon={Icon.Globe} />
                      <Action.CreateQuicklink
                        title="Save as Quicklink"
                        icon={Icon.Link}
                        quicklink={{ name: menu.path, link: url, icon: Icon.AppWindow }}
                      />
                      <Action.CopyToClipboard title="Copy Menu URL" content={url} icon={Icon.CopyClipboard} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action.Push
                        title="Model Settings"
                        icon={Icon.Gear}
                        target={<ModelSettingsView onChanged={loadSettings} onProfilesChanged={reload} />}
                      />
                      <Action.Push
                        title="Switch Profile"
                        icon={Icon.Switch}
                        target={<ProfileSwitcher onChanged={reload} />}
                      />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}

      {!hasError && isQueryLongEnough
        ? orderedResults.map((result) =>
            result.records.length > 0 ? (
              <List.Section
                key={result.config.model}
                title={result.config.title}
                subtitle={`${result.records.length} ${result.records.length === 1 ? "result" : "results"}`}
              >
                {result.records.map((record) => (
                  <RecordListItem
                    key={`${result.config.model}-${record.id}`}
                    config={result.config}
                    record={record}
                    meta={metaByModel[result.config.model] ?? {}}
                    profile={profile}
                    reload={reload}
                    onRefresh={retry}
                    onSearchInModel={() => openModel(result.config, query)}
                  />
                ))}
              </List.Section>
            ) : null,
          )
        : null}

      {tooShort ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={`Type at least ${MIN_QUERY_LENGTH} characters`}
          description="Search across all enabled models at once, or clear the search bar to pick a model."
          actions={panelActions()}
        />
      ) : null}

      {isQueryLongEnough && issueCount > 0 && !(hasError && menuMatches.length === 0) ? (
        <List.Section title="Issues" subtitle={`${issueCount} search ${issueCount === 1 ? "problem" : "problems"}`}>
          {menuErrorMessage ? (
            <List.Item
              icon={Icon.Warning}
              title={menuErrorMessage.title}
              subtitle={`Menus: ${menuErrorMessage.message}`}
              actions={issueActions()}
            />
          ) : null}
          {hasError && errorMessage ? (
            <List.Item
              icon={Icon.Warning}
              title={errorMessage.title}
              subtitle={errorMessage.message}
              actions={issueActions()}
            />
          ) : (
            failedModels.map((result) => {
              const message = toUserMessage(result.error, {
                model: result.config.model,
                notInstalledHint: result.config.notInstalledHint,
              });
              return (
                <List.Item
                  key={`issue-${result.config.model}`}
                  icon={Icon.Warning}
                  title={`${result.config.title}: ${message.title}`}
                  subtitle={message.message}
                  actions={issueActions(result.config)}
                />
              );
            })
          )}
        </List.Section>
      ) : null}

      {!hasError && showNoResults && failedModels.length === 0 && !menuErrorMessage ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No results"
          description={`No records or menus match "${query}".`}
          actions={panelActions()}
        />
      ) : null}
    </List>
  );
}
