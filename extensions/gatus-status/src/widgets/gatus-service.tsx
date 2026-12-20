import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  LocalStorage,
  openCommandPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fetchMetrics, fetchStatuses, getStatus, type GatusEndpoint } from "../gatus";
import { formatUptime, selectEndpoint } from "../service-status";
import { widgetActions, widgetEmptyState } from "../widget-statuses";

const statusLabels = { UP: "🟢 UP", DOWN: "🔴 DOWN", UNKNOWN: "⚪ UNKNOWN" };

function endpointLabel(endpoint: GatusEndpoint) {
  return endpoint.group ? `${endpoint.name} · ${endpoint.group}` : endpoint.name;
}

async function loadService(baseUrl: string, selectionKey: string, period: string, authToken?: string) {
  const [endpoints, savedKey] = await Promise.all([
    fetchStatuses(baseUrl, authToken),
    LocalStorage.getItem<string>(selectionKey),
  ]);
  const endpoint = selectEndpoint(endpoints, savedKey);
  if (!endpoint) return { endpoints, endpoint, missing: savedKey !== undefined };
  if (savedKey === undefined) await LocalStorage.setItem(selectionKey, endpoint.key);
  const metrics = await fetchMetrics(baseUrl, endpoint.key, period, authToken);
  return { endpoints, endpoint, ...metrics };
}

export default function GatusService() {
  const { gatusUrl, authToken, period } = getPreferenceValues<Preferences.Widgets.GatusService>();
  const baseUrl = gatusUrl.replace(/\/+$/, "");
  const selectionKey = `gatus-service:${baseUrl}`;
  const { data, error, isLoading, revalidate } = usePromise(loadService, [baseUrl, selectionKey, period, authToken], {
    onError: () => {},
  });

  async function chooseEndpoint(key: string) {
    await LocalStorage.setItem(selectionKey, key);
    await revalidate();
  }

  const actions = widgetActions(baseUrl, revalidate, [
    !error && data && data.endpoints.length > (data.endpoint ? 1 : 0) && (
      <ActionPanel.Submenu key="choose" title="Choose Endpoint" icon={Icon.List}>
        {data.endpoints.map((item) => (
          <Action
            key={item.key}
            title={`${statusLabels[getStatus(item)]} · ${endpointLabel(item)}`}
            icon={item.key === data.endpoint?.key ? Icon.Checkmark : Icon.Circle}
            onAction={() => chooseEndpoint(item.key)}
          />
        ))}
      </ActionPanel.Submenu>
    ),
    <Action key="period" title="Change Metrics Period" icon={Icon.Clock} onAction={openCommandPreferences} />,
  ]);

  if (!data?.endpoint || error) {
    const emptyState =
      !error && data?.missing
        ? {
            title: "Endpoint unavailable",
            subtitle: data.endpoints.length ? "Use Choose Endpoint" : "No endpoints available",
          }
        : widgetEmptyState(error);
    return (
      <Widget.Stats isLoading={isLoading} actions={actions}>
        <Widget.EmptyState {...emptyState} />
      </Widget.Stats>
    );
  }
  const { endpoint, uptime, responseTime } = data;
  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      <Widget.Stats.Item title={endpointLabel(endpoint)} value={statusLabels[getStatus(endpoint)]} />
      <Widget.Stats.Item title={`Uptime · ${period}`} value={formatUptime(uptime)} />
      <Widget.Stats.Item
        title={`Avg response · ${period}`}
        value={responseTime === undefined ? "—" : `${responseTime} ms`}
      />
    </Widget.Stats>
  );
}
