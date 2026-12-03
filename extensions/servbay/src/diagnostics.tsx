import { useCallback, useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  showToast,
  Keyboard,
} from "@raycast/api";
import { isServBayInstalled } from "./lib/servbay";
import { DiagnosticCheck, runDiagnosticsViaMcp } from "./lib/mcp";
import { ServBayNotInstalledView } from "./components/NotInstalledView";

const SCOPE_TITLES: Record<string, string> = {
  system: "System",
  servbay: "ServBay App",
  ports: "Ports",
  dns: "DNS",
  certs: "Certificates",
  packages: "Packages",
  config: "Configuration",
  services: "Services",
  ai_gateway: "AI Gateway",
  mcp: "MCP",
  websites: "Websites",
  domains: "Domains",
  demo: "Demo Website",
  admin: "Admin",
};

function ServBayDiagnosticsCommandContent() {
  const [checks, setChecks] = useState<DiagnosticCheck[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<string>("problems");

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      setChecks(await runDiagnosticsViaMcp());
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to run diagnostics",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const failed = checks.filter((c) => !c.ok);
  const visible = filter === "problems" ? failed : checks;

  const scopes = Array.from(new Set(visible.map((c) => c.scope)));

  const report = checks
    .map((c) => `[${c.ok ? "OK" : "FAIL"}] ${c.name}: ${c.detail}`)
    .join("\n");

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search diagnostic checks..."
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={setFilter}>
          <List.Dropdown.Item
            title={`Problems (${failed.length})`}
            value="problems"
          />
          <List.Dropdown.Item
            title={`All Checks (${checks.length})`}
            value="all"
          />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title={isLoading ? "Running Diagnostics..." : "No Problems Found"}
        description={isLoading ? undefined : "All ServBay checks passed."}
      />
      {scopes.map((scope) => (
        <List.Section
          key={scope}
          title={SCOPE_TITLES[scope] ?? scope}
          subtitle={`${visible.filter((c) => c.scope === scope).length}`}
        >
          {visible
            .filter((c) => c.scope === scope)
            .map((check, i) => {
              const [group, ...rest] = check.name.split(" / ");
              const title = rest.join(" / ") || group;
              return (
                <List.Item
                  key={`${check.name}-${i}`}
                  icon={
                    check.ok
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : { source: Icon.XMarkCircle, tintColor: Color.Red }
                  }
                  title={title.trim()}
                  subtitle={rest.length > 0 ? group : undefined}
                  keywords={[check.detail]}
                  detail={
                    <List.Item.Detail
                      markdown={`## ${check.name}\n\n**${check.ok ? "Passed" : "Failed"}**\n\n\`\`\`\n${check.detail}\n\`\`\``}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard
                        title="Copy Detail"
                        content={check.detail}
                      />
                      <Action.CopyToClipboard
                        title="Copy Full Report"
                        content={report}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                      />
                      <Action
                        title="Run Again"
                        icon={Icon.RotateClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={refresh}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
        </List.Section>
      ))}
    </List>
  );
}

export default function ServBayDiagnosticsCommand() {
  if (!isServBayInstalled()) return <ServBayNotInstalledView />;
  return <ServBayDiagnosticsCommandContent />;
}
