import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  addCustomCountryServer,
  CountryServerEntry,
  getCountryFlag,
  getEntryDisplayName,
  importServersFromClipboardText,
  loadSubscriptionCatalog,
  recordDiscoveredServer,
  removeSavedCountryServer,
  resolveHappMatchNames,
  stripLeadingFlag,
  SubscriptionGroup,
  withLocalizedNames,
} from "./lib/countries";
import { getHappStatus, HappStatus, switchHappServerAndConnect } from "./lib/happ";
import { getUiLanguage, getUiStrings, localizeServerName } from "./lib/i18n";
import { formatPingValue, getPingColor, measureServerTcpPing, pingAllServers, ServerTcpPingResult } from "./lib/ping";

function AddCountryForm({
  groups,
  defaultSubId,
  onAdded,
}: {
  groups: SubscriptionGroup[];
  defaultSubId: number | null;
  onAdded: () => void | Promise<void>;
}) {
  const { pop } = useNavigation();
  const lang = getUiLanguage();
  const [nameError, setNameError] = useState<string | undefined>();

  async function handleSubmit(values: { name: string; host?: string; port?: string; subscriptionKey?: string }) {
    const trimmedName = values.name.trim();
    if (!trimmedName) {
      setNameError(lang === "ru" ? "Укажите название страны или сервера" : "Country or server name is required");
      return;
    }
    const parsedPort = values.port?.trim() ? Number.parseInt(values.port.trim(), 10) : undefined;
    const selectedGroup = groups.find((g) => g.key === values.subscriptionKey);
    await addCustomCountryServer({
      name: trimmedName,
      host: values.host?.trim() || undefined,
      port: Number.isFinite(parsedPort) ? parsedPort : undefined,
      subscriptionId: selectedGroup?.subscriptionId ?? defaultSubId,
      subscriptionTitle: selectedGroup?.title ?? null,
    });
    await onAdded();
    await showToast({
      style: Toast.Style.Success,
      title: `${lang === "ru" ? "Добавлено" : "Added"}: "${localizeServerName(trimmedName, lang)}"`,
    });
    pop();
  }

  const defaultKey = groups.find((g) => g.subscriptionId === defaultSubId)?.key ?? groups[0]?.key ?? "";
  const saveTitle = lang === "ru" ? "Сохранить страну" : "Save Country";

  return (
    <Form
      navigationTitle={lang === "ru" ? "Добавить страну / сервер Happ" : "Add Happ Country / Server"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={saveTitle} icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {groups.length > 0 && (
        <Form.Dropdown
          id="subscriptionKey"
          title={lang === "ru" ? "Подписка" : "Subscription"}
          defaultValue={defaultKey}
        >
          {groups.map((g) => (
            <Form.Dropdown.Item key={g.key} value={g.key} title={g.title} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField
        id="name"
        title={lang === "ru" ? "Страна / Сервер" : "Country / Server Name"}
        placeholder={lang === "ru" ? "Германия" : "Germany"}
        info={
          lang === "ru" ? "Название страны на английском или русском." : "Country or server name in English or Russian."
        }
        error={nameError}
        onChange={() => nameError && setNameError(undefined)}
      />
      <Form.TextField
        id="host"
        title={lang === "ru" ? "Хост сервера (опционально)" : "Server Host (Optional)"}
        placeholder="de-01-1.example.com"
        info={lang === "ru" ? "Хост или IP для прямого замера пинга." : "Optional hostname/IP for direct ping tests."}
      />
      <Form.TextField
        id="port"
        title={lang === "ru" ? "Порт сервера (опционально)" : "Server Port (Optional)"}
        placeholder="443"
        defaultValue="443"
      />
    </Form>
  );
}

export function isEntryActive(entry: CountryServerEntry, status: HappStatus | undefined): boolean {
  const active = status?.activeServer;
  if (!active) return false;
  if (
    entry.subscriptionId !== null &&
    entry.subscriptionId !== undefined &&
    active.subscriptionId !== null &&
    entry.subscriptionId !== active.subscriptionId
  ) {
    return false;
  }
  if (entry.host && active.host && entry.host.toLowerCase() === active.host.toLowerCase()) {
    return true;
  }
  if (active.name) {
    const activeClean = stripLeadingFlag(active.name).toLowerCase();
    const activeEn = localizeServerName(active.name, "en").toLowerCase();
    return activeClean === entry.name.toLowerCase() || activeEn === entry.nameEn.toLowerCase();
  }
  return false;
}

export default function CountriesCommand() {
  const lang = getUiLanguage();
  const ui = getUiStrings(lang);

  const [searchText, setSearchText] = useState("");
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>("all");
  const [pingById, setPingById] = useState<Record<string, ServerTcpPingResult>>({});
  const [isPinging, setIsPinging] = useState(false);

  const { data, isLoading, revalidate } = useCachedPromise(
    async () => {
      const status = await getHappStatus();
      const catalog = await loadSubscriptionCatalog(status);
      return { status, ...catalog };
    },
    [],
    { keepPreviousData: true },
  );

  const status = data?.status;
  const groups = data?.groups ?? [];
  const presetCountries = data?.presetCountries ?? [];

  const visibleGroups = selectedGroupKey === "all" ? groups : groups.filter((g) => g.key === selectedGroupKey);

  const targetPresetGroup =
    (selectedGroupKey !== "all" ? groups.find((g) => g.key === selectedGroupKey) : undefined) ??
    groups.find((g) => g.subscriptionId === status?.activeServer?.subscriptionId) ??
    groups[0];

  async function handleSelectCountry(
    entry: CountryServerEntry,
    group?: SubscriptionGroup,
    overrideSubId?: number | null,
  ) {
    const targetSubId = overrideSubId !== undefined ? overrideSubId : entry.subscriptionId;
    const displayName = getEntryDisplayName(entry, lang);
    const { primaryName, fallbackName } = resolveHappMatchNames(entry, group);

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: lang === "ru" ? `Подключение к ${displayName}...` : `Connecting to ${displayName}...`,
    });

    try {
      const updated = await switchHappServerAndConnect({
        name: primaryName,
        fallbackName,
        host: entry.host,
        port: entry.port,
        serverId: entry.serverId,
        subscriptionId: targetSubId,
        guid: entry.guid,
      });

      if (updated.activeServer) {
        await recordDiscoveredServer(updated.activeServer, updated.subscriptions);
      }
      await revalidate();

      const resolvedRaw = updated.activeServer?.name ? stripLeadingFlag(updated.activeServer.name) : null;
      const resolvedEn = resolvedRaw ? localizeServerName(resolvedRaw, "en") : null;
      const resolvedDisplay = resolvedRaw ? localizeServerName(resolvedRaw, lang) : displayName;

      const matched =
        !resolvedEn ||
        resolvedEn.toLowerCase().includes(entry.nameEn.toLowerCase()) ||
        entry.nameEn.toLowerCase().includes(resolvedEn.toLowerCase()) ||
        (Boolean(entry.host) && updated.activeServer?.host?.toLowerCase() === entry.host?.toLowerCase());

      if (updated.connected && matched) {
        toast.style = Toast.Style.Success;
        toast.title = `${ui.connected}: ${resolvedDisplay}`;
        toast.message = updated.activeServer?.host
          ? `${updated.activeServer.host}:${updated.activeServer.port ?? 443}`
          : undefined;
      } else if (!matched && resolvedDisplay) {
        toast.style = Toast.Style.Failure;
        toast.title =
          lang === "ru"
            ? `"${displayName}" не найдена в выбранной подписке`
            : `"${displayName}" not found in selected subscription`;
        toast.message = lang === "ru" ? `Happ остался на "${resolvedDisplay}"` : `Happ stayed on "${resolvedDisplay}"`;
      } else {
        toast.style = Toast.Style.Success;
        toast.title = `${ui.selected}: ${resolvedDisplay}`;
        toast.message = updated.connected
          ? ui.connected
          : lang === "ru"
            ? "Проверьте статус в окне Happ"
            : "Check Happ window for connection status";
      }
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = lang === "ru" ? `Не удалось переключить на ${displayName}` : `Failed to switch to ${displayName}`;
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  async function handlePingSingle(entry: CountryServerEntry) {
    const displayName = getEntryDisplayName(entry, lang);
    if (!entry.host) {
      await showToast({
        style: Toast.Style.Failure,
        title: lang === "ru" ? "Хост ещё не известен" : "Host not discovered yet",
        message:
          lang === "ru"
            ? "Подключитесь к этой стране один раз в Happ, чтобы сохранить адрес сервера."
            : "Connect to this country once in Happ (or import server JSON/links) to cache its host.",
      });
      return;
    }
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: lang === "ru" ? `Проверка пинга ${displayName}...` : `Pinging ${displayName}...`,
    });
    const currentStatus = await getHappStatus();
    const res = await measureServerTcpPing(entry.host, entry.port ?? 443, currentStatus);
    setPingById((prev) => ({ ...prev, [entry.id]: res }));
    toast.style = res.latencyMs !== null ? Toast.Style.Success : Toast.Style.Failure;
    toast.title =
      res.latencyMs !== null ? `${displayName}: ${res.latencyMs} ms` : `${displayName}: ${res.error ?? "Timeout"}`;
  }

  async function handlePingAllVisible() {
    const targets = visibleGroups.flatMap((g) => g.servers).filter((s) => Boolean(s.host));
    if (targets.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: lang === "ru" ? "Нет известных хостов для пинга" : "No server hosts available to ping",
        message:
          lang === "ru"
            ? "Подключитесь к странам или импортируйте JSON/ссылки из буфера обмена."
            : "Connect to countries once or import JSON/links from clipboard.",
      });
      return;
    }
    setIsPinging(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title:
        lang === "ru"
          ? `Тест пинга по ${targets.length} серверам...`
          : `Testing ping across ${targets.length} countries...`,
    });
    try {
      const currentStatus = await getHappStatus();
      const { byId, fastest } = await pingAllServers(targets, currentStatus);
      setPingById((prev) => ({ ...prev, ...byId }));
      toast.style = Toast.Style.Success;
      toast.title = fastest
        ? `${ui.fastestTag}: ${fastest.server.flag} ${getEntryDisplayName(fastest.server, lang)} (${fastest.latencyMs} ms)`
        : `Tested ${targets.length}`;
    } finally {
      setIsPinging(false);
    }
  }

  async function handleImportClipboard(group: SubscriptionGroup | undefined) {
    const text = await Clipboard.readText();
    if (!text?.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: lang === "ru" ? "Буфер обмена пуст" : "Clipboard is empty",
      });
      return;
    }
    const count = await importServersFromClipboardText(text, group?.subscriptionId ?? null, group?.title ?? null);
    if (count === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: lang === "ru" ? "Серверы в буфере не найдены" : "No servers found in clipboard",
        message:
          lang === "ru"
            ? "Скопируйте JSON из Happ ('Copy JSON') или ссылки VLESS/VMess/Trojan/SS."
            : "Copy Xray JSON ('Copy JSON' in Happ) or VLESS/VMess/Trojan/SS links first.",
      });
      return;
    }
    await revalidate();
    await showToast({
      style: Toast.Style.Success,
      title: lang === "ru" ? `Импортировано серверов: ${count}` : `Imported ${count} server(s)`,
      message: group?.title,
    });
  }

  async function handleForceRefreshSubscriptions() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: lang === "ru" ? "Обновление подписок..." : "Refreshing subscriptions...",
    });
    try {
      const currentStatus = await getHappStatus();
      await loadSubscriptionCatalog(currentStatus, { forceRefresh: true });
      await revalidate();
      toast.style = Toast.Style.Success;
      toast.title = lang === "ru" ? "Подписки обновлены" : "Subscriptions refreshed";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = lang === "ru" ? "Ошибка обновления" : "Refresh failed";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  function renderCountryItem(entry: CountryServerEntry, group?: SubscriptionGroup) {
    const active = isEntryActive(entry, status);
    const pingRes = pingById[entry.id];
    const displayName = getEntryDisplayName(entry, lang);

    const accessories: List.Item.Accessory[] = [];
    if (pingRes !== undefined) {
      accessories.push({
        tag: {
          value: formatPingValue(pingRes.latencyMs),
          color: getPingColor(pingRes.latencyMs),
        },
      });
    }
    if (active) {
      accessories.push({
        tag: {
          value: status?.connected ? ui.connected : ui.selected,
          color: status?.connected ? Color.Green : Color.Blue,
        },
      });
    }

    const subtitleParts: string[] = [];
    if (entry.host) {
      subtitleParts.push(`${entry.host}:${entry.port ?? 443}`);
    } else if (entry.source === "preset" && targetPresetGroup) {
      subtitleParts.push(targetPresetGroup.title);
    }
    if (entry.protocol) {
      subtitleParts.push(entry.protocol);
    }

    const effectiveSubId = entry.subscriptionId ?? group?.subscriptionId ?? targetPresetGroup?.subscriptionId ?? null;
    const selectTitle = lang === "ru" ? "Выбрать и подключить VPN" : "Select & Connect VPN";
    const pingAllTitle = lang === "ru" ? "Тест пинга (все страны)" : "Test Ping (All Countries)";
    const pingThisTitle = lang === "ru" ? "Тест пинга (этот сервер)" : "Test Ping (This Server)";
    const addCountryTitle = lang === "ru" ? "Добавить страну / сервер" : "Add Custom Country / Server";
    const importTitle = lang === "ru" ? "Импорт серверов из буфера обмена" : "Import Servers from Clipboard";
    const removeTitle = lang === "ru" ? "Удалить из сохранённых" : "Remove from Saved List";
    const refreshTitle = lang === "ru" ? "Обновить подписки" : "Refresh Subscriptions";

    return (
      <List.Item
        key={`${group?.key ?? "preset"}:${entry.id}`}
        title={`${entry.flag}  ${displayName}`}
        subtitle={subtitleParts.join(" · ")}
        keywords={[entry.nameEn, entry.nameRu, entry.name, entry.host ?? "", group?.title ?? ""]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <Action
              title={selectTitle}
              icon={Icon.Wifi}
              onAction={() => handleSelectCountry(entry, group ?? targetPresetGroup, effectiveSubId)}
            />
            <Action
              title={pingAllTitle}
              icon={Icon.Bolt}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "p" },
                Windows: { modifiers: ["ctrl"], key: "p" },
              }}
              onAction={handlePingAllVisible}
            />
            {entry.host && (
              <Action
                title={pingThisTitle}
                icon={Icon.Gauge}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "t" },
                  Windows: { modifiers: ["ctrl"], key: "t" },
                }}
                onAction={() => handlePingSingle(entry)}
              />
            )}
            <Action.Push
              title={addCountryTitle}
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<AddCountryForm groups={groups} defaultSubId={effectiveSubId} onAdded={revalidate} />}
            />
            <Action
              title={importTitle}
              icon={Icon.Clipboard}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "i" },
                Windows: { modifiers: ["ctrl"], key: "i" },
              }}
              onAction={() => handleImportClipboard(group ?? targetPresetGroup)}
            />
            {(entry.source === "discovered" || entry.source === "custom") && !active && (
              <Action
                title={removeTitle}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={async () => {
                  await removeSavedCountryServer(entry);
                  await revalidate();
                }}
              />
            )}
            <Action
              title={refreshTitle}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={handleForceRefreshSubscriptions}
            />
          </ActionPanel>
        }
      />
    );
  }

  const trimmedQuery = searchText.trim();
  const allKnown = [...groups.flatMap((g) => g.servers), ...presetCountries];
  const exactMatchExists = allKnown.some(
    (item) =>
      item.name.toLowerCase() === trimmedQuery.toLowerCase() ||
      item.nameEn.toLowerCase() === trimmedQuery.toLowerCase() ||
      item.nameRu.toLowerCase() === trimmedQuery.toLowerCase(),
  );

  const localizedQueryDisplay = trimmedQuery ? localizeServerName(trimmedQuery, lang) : "";
  const customConnectTitle = lang === "ru" ? "Подключить выбранную страну" : "Connect to Custom Country";

  return (
    <List
      isLoading={isLoading || isPinging}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={
        lang === "ru"
          ? "Поиск страны или сервера по всем подпискам..."
          : "Search country or server across subscriptions..."
      }
      searchBarAccessory={
        groups.length > 1 ? (
          <List.Dropdown
            tooltip={lang === "ru" ? "Фильтр по подписке" : "Filter by Subscription"}
            value={selectedGroupKey}
            onChange={setSelectedGroupKey}
          >
            <List.Dropdown.Item title={`${ui.allSubscriptions} (${groups.length})`} value="all" />
            <List.Dropdown.Section title={ui.subscriptionsSection}>
              {groups.map((g) => (
                <List.Dropdown.Item
                  key={g.key}
                  title={g.expectedCount ? `${g.title} (${g.expectedCount})` : g.title}
                  value={g.key}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {visibleGroups.map((group) => {
        const countLabel =
          group.expectedCount && group.expectedCount > group.servers.length
            ? lang === "ru"
              ? `${group.servers.length} из ${group.expectedCount} в Happ`
              : `${group.servers.length} cached / ${group.expectedCount} in Happ`
            : lang === "ru"
              ? `Серверов: ${group.servers.length}`
              : `${group.servers.length} server${group.servers.length === 1 ? "" : "s"}`;

        return (
          <List.Section key={group.key} title={group.title} subtitle={countLabel}>
            {group.servers.map((srv) => renderCountryItem(srv, group))}
          </List.Section>
        );
      })}

      <List.Section title={ui.quickCountryPresets} subtitle={targetPresetGroup ? targetPresetGroup.title : undefined}>
        {presetCountries.map((preset) => renderCountryItem(preset, targetPresetGroup))}
      </List.Section>

      {trimmedQuery.length > 0 && !exactMatchExists && (
        <List.Section title={lang === "ru" ? "Ручной выбор" : "Custom Match"}>
          <List.Item
            title={`${getCountryFlag(trimmedQuery)}  ${localizedQueryDisplay}`}
            subtitle={targetPresetGroup ? targetPresetGroup.title : "Happ"}
            actions={
              <ActionPanel>
                <Action
                  title={customConnectTitle}
                  icon={Icon.Wifi}
                  onAction={() =>
                    handleSelectCountry(
                      withLocalizedNames({
                        id: `query:${trimmedQuery}`,
                        name: trimmedQuery,
                        flag: getCountryFlag(trimmedQuery),
                        subscriptionId: targetPresetGroup?.subscriptionId ?? null,
                        source: "preset",
                      }),
                      targetPresetGroup,
                      targetPresetGroup?.subscriptionId ?? null,
                    )
                  }
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}
