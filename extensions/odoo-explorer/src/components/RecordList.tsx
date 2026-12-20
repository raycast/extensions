import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { getAvailableFilters } from "../lib/domain";
import { isAbortError, toUserMessage } from "../lib/errors";
import { getResolvedPreferences } from "../lib/raycast-preferences";
import { ModelConfig, OdooRecord } from "../lib/types";
import ConnectionGuard, { ConnectionContext } from "./ConnectionGuard";
import ProfileSwitcher from "./ProfileSwitcher";
import RecordListItem from "./RecordListItem";

interface Props {
  config: ModelConfig;
  initialQuery?: string;
  pushed?: boolean;
}

export default function RecordList({ config, initialQuery, pushed }: Props) {
  return (
    <ConnectionGuard>
      {(context) => (
        <RecordListContent
          key={context.profile.id}
          config={config}
          initialQuery={initialQuery}
          pushed={pushed}
          {...context}
        />
      )}
    </ConnectionGuard>
  );
}

function RecordListContent({ config, initialQuery, pushed, profile, client, reload }: Props & ConnectionContext) {
  const [searchText, setSearchText] = useState(initialQuery ?? "");
  const [filterKey, setFilterKey] = useState(config.filters[0]?.key ?? "all");
  const recordsAbortable = useRef<AbortController>(null);
  const lastRecords = useRef<OdooRecord[]>([]);
  const { searchLimit } = getResolvedPreferences();

  const fieldsState = usePromise(
    (profileId: string, model: string) => {
      void profileId;
      return client.fieldsGet(model);
    },
    [profile.id, config.model],
    { onError: () => undefined },
  );

  const availableFilters = getAvailableFilters(config, fieldsState.data);
  const activeFilterKey = availableFilters.some((filter) => filter.key === filterKey)
    ? filterKey
    : (availableFilters[0]?.key ?? "all");

  const recordsState = usePromise(
    (query: string, filter: string, profileId: string) => {
      void profileId;
      return client.searchRecords<OdooRecord>(config, query, filter, searchLimit, recordsAbortable.current?.signal);
    },
    [searchText, activeFilterKey, profile.id],
    { abortable: recordsAbortable, onError: () => undefined },
  );

  if (recordsState.data) {
    lastRecords.current = recordsState.data;
  }

  const error = recordsState.isLoading ? undefined : recordsState.error;
  const hasError = Boolean(error && !isAbortError(error));
  const errorMessage = hasError
    ? toUserMessage(error, { model: config.model, notInstalledHint: config.notInstalledHint })
    : undefined;

  const records = hasError ? [] : (recordsState.data ?? lastRecords.current);
  const meta = fieldsState.data ?? {};
  const isLoading = recordsState.isLoading || fieldsState.isLoading;
  const hasQuery = searchText.trim().length > 0;

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={config.searchPlaceholder ?? `Search ${config.title.toLowerCase()}...`}
      searchBarAccessory={
        availableFilters.length > 0 ? (
          <List.Dropdown tooltip="Filter" value={activeFilterKey} onChange={setFilterKey} storeValue>
            {availableFilters.map((filter) => (
              <List.Dropdown.Item key={filter.key} value={filter.key} title={filter.title} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
      throttle
      navigationTitle={pushed ? `${config.title} — ${profile.name}` : undefined}
    >
      {hasError && errorMessage ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errorMessage.title}
          description={errorMessage.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => recordsState.revalidate()}
              />
              <Action.Push title="Switch Profile" icon={Icon.Switch} target={<ProfileSwitcher onChanged={reload} />} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}

      {!hasError ? (
        <List.Section
          title={config.title}
          subtitle={`${records.length} ${records.length === 1 ? "record" : "records"}`}
        >
          {records.map((record) => (
            <RecordListItem
              key={record.id}
              config={config}
              record={record}
              meta={meta}
              profile={profile}
              client={client}
              reload={reload}
              onRefresh={() => recordsState.revalidate()}
            />
          ))}
        </List.Section>
      ) : null}

      {!hasError && records.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={hasQuery ? "No results" : `No ${config.title.toLowerCase()} found`}
          description={
            hasQuery
              ? `No ${config.title.toLowerCase()} match "${searchText}". Try a different search or filter.`
              : `No ${config.title.toLowerCase()} are visible with this user's access rights.`
          }
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => recordsState.revalidate()} />
              <Action.Push title="Switch Profile" icon={Icon.Switch} target={<ProfileSwitcher onChanged={reload} />} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
