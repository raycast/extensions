import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import type { BusyError } from "../api/errors";
import { PreferencesAction, RefreshAction } from "../components/actions";
import { useDevice } from "../components/use-device";
import { APPS_FIRMWARE_VERSION, MIN_API_VERSION, testConnection, type ConnectionReport } from "../services/device";

type Check = { title: string; subtitle: string; state: "passed" | "warning" | "failed" | "waiting" };

const STATE_ICONS = {
  passed: { source: Icon.CheckCircle, tintColor: Color.Green },
  warning: { source: Icon.Warning, tintColor: Color.Orange },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
  waiting: { source: Icon.Circle, tintColor: Color.SecondaryText },
};

export default function TestBusyConnection() {
  const { data, error, isLoading, revalidate } = useDevice(testConnection);
  const checks = getChecks(data, error, isLoading);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search test results">
      <List.Section title="Connection Test">
        {checks.map((check) => (
          <List.Item
            key={check.title}
            icon={STATE_ICONS[check.state]}
            title={check.title}
            subtitle={check.subtitle}
            actions={
              <ActionPanel>
                <RefreshAction title="Test Connection" onRefresh={revalidate} />
                <PreferencesAction />
                <Action.CopyToClipboard title="Copy Test Report" content={toReport(checks)} />
                <Action.OpenInBrowser title="Open Setup Guide" url="https://docs.busy.app/bar/dev/http-api" />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function getChecks(report: ConnectionReport | undefined, error: BusyError | undefined, isLoading: boolean): Check[] {
  if (error && !isLoading) return [{ title: error.title, subtitle: error.message, state: "failed" }];
  if (!report) return [{ title: "Testing Connection", subtitle: "", state: "waiting" }];

  const { reachable, access } = report;
  if (!reachable.ok) {
    return [
      { title: reachable.error.title, subtitle: reachable.error.message, state: "failed" },
      { title: "Password", subtitle: "Not tested", state: "waiting" },
      { title: "Firmware", subtitle: "Not tested", state: "waiting" },
    ];
  }
  const { apiVersion, supported, appsSupported } = reachable.value;
  const firmware = access?.ok ? `Firmware ${access.value.firmware.version}, API ${apiVersion}` : `API ${apiVersion}`;
  return [
    { title: "Device Found", subtitle: "The BUSY Bar answers", state: "passed" },
    access?.ok
      ? { title: "Access Allowed", subtitle: "The BUSY Bar accepts requests", state: "passed" }
      : { title: access?.error.title ?? "Password", subtitle: access?.error.message ?? "", state: "failed" },
    !supported
      ? {
          title: "Firmware Too Old",
          subtitle: `${firmware}. Update to API ${MIN_API_VERSION} or later.`,
          state: "failed",
        }
      : !appsSupported
        ? {
            title: "Firmware Partly Supported",
            subtitle: `${firmware}. To see, quit, or restart the running app, use firmware ${APPS_FIRMWARE_VERSION} or later.`,
            state: "warning",
          }
        : { title: "Firmware Supported", subtitle: firmware, state: "passed" },
  ];
}

/** Contains no address and no password, so it is safe to share. */
function toReport(checks: Check[]): string {
  return [
    "BUSY Control connection test",
    ...checks.map((check) => `${check.state}: ${check.title}. ${check.subtitle}`),
  ].join("\n");
}
