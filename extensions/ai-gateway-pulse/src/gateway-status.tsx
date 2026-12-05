import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COMPANION_MCP_REPO_URL,
  GatewayProbeResult,
  buildMcpClientConfigJson,
  buildX402SpecJson,
  probeOpenAiGateway,
} from "./lib/router";

export default function GatewayStatusCommand() {
  const prefs = getPreferenceValues<Preferences.GatewayStatus>();
  const configuredUrl = prefs.gatewayBaseUrl?.trim() ?? "";
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(configuredUrl));
  const [probe, setProbe] = useState<GatewayProbeResult | null>(null);
  const [searchText, setSearchText] = useState<string>("");
  const abortRef = useRef<AbortController | null>(null);

  const runProbe = useCallback(async () => {
    abortRef.current?.abort();
    if (!configuredUrl) {
      abortRef.current = null;
      setProbe(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);

    const result = await probeOpenAiGateway({
      baseUrl: configuredUrl,
      apiKey: prefs.gatewayApiKey,
      gatewayType: prefs.gatewayType,
      timeoutMs: 6000,
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      return;
    }

    setProbe(result);
    setIsLoading(false);
    await showToast({
      style: result.ok ? Toast.Style.Success : Toast.Style.Failure,
      title: result.ok
        ? `Gateway OK (${result.latencyMs} ms)`
        : "Gateway Probe Failed",
      message: result.ok
        ? `${result.modelCount} models reported by ${prefs.gatewayType}`
        : (result.error ?? "Unable to reach /v1/models"),
    });
  }, [configuredUrl, prefs.gatewayApiKey, prefs.gatewayType]);

  useEffect(() => {
    void runProbe();
    return () => {
      abortRef.current?.abort();
    };
  }, [runProbe]);

  const mcpConfigJson = buildMcpClientConfigJson({
    licenseKey: prefs.mcpProLicenseKey,
  });
  const x402SpecJson = buildX402SpecJson();

  const query = searchText.trim().toLowerCase();
  const filteredModels = (probe?.models ?? []).filter((m) =>
    query ? m.id.toLowerCase().includes(query) : true,
  );

  const healthTag = probe
    ? probe.ok
      ? { value: `${probe.latencyMs} ms`, color: Color.Green }
      : {
          value: probe.statusCode ? `HTTP ${probe.statusCode}` : "Unreachable",
          color: Color.Red,
        }
    : { value: "Probing...", color: Color.Yellow };

  const summaryMarkdown = probe
    ? [
        `# ${prefs.gatewayType} Gateway Pulse`,
        "",
        `- **Status**: ${probe.ok ? "Healthy (`200 OK`)" : `Error (\`${probe.error ?? "Unknown"}\`)`}`,
        `- **Endpoint**: \`${probe.endpoint}\``,
        `- **Latency**: \`${probe.latencyMs} ms\``,
        `- **Models Available**: \`${probe.modelCount}\``,
        `- **Bearer Auth Sent**: \`${probe.authConfigured ? "Yes (hidden)" : "No"}\``,
        `- **Checked At**: \`${probe.checkedAtIso}\``,
        "",
        "## Quick Actions",
        "- Copy MCP client configuration JSON for Claude Code or Cursor",
        "- View companion MCP server docs or copy dual-chain x402 USDC spec",
      ].join("\n")
    : "Probing configured `/v1/models` endpoint...";

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(configuredUrl)}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Filter gateway models by ID (e.g. claude, gpt, deepseek)..."
    >
      {!configuredUrl ? (
        <List.EmptyView
          icon={Icon.Globe}
          title="Configure Gateway Base URL"
          description="Set your sub2api, new-api, or LiteLLM URL in Extension Preferences to probe /v1/models latency and available models."
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={() => void openExtensionPreferences()}
              />
              <Action.OpenInBrowser
                title="Open Companion MCP Repository"
                url={COMPANION_MCP_REPO_URL}
              />
              <Action.CopyToClipboard
                title="Copy MCP Config JSON"
                content={mcpConfigJson}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="Gateway Health">
            <List.Item
              title={`${prefs.gatewayType} Pulse`}
              subtitle={probe?.endpoint ?? configuredUrl}
              icon={{
                source: probe?.ok ? Icon.CheckCircle : Icon.ExclamationMark,
                tintColor: probe?.ok ? Color.Green : Color.Orange,
              }}
              accessories={[
                { tag: healthTag },
                { text: `${probe?.modelCount ?? 0} models` },
              ]}
              detail={<List.Item.Detail markdown={summaryMarkdown} />}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Gateway">
                    <Action
                      title="Refresh Gateway Probe"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void runProbe()}
                    />
                    <Action.CopyToClipboard
                      title="Copy Endpoint URL"
                      content={probe?.endpoint ?? configuredUrl}
                    />
                    <Action
                      title="Open Extension Preferences"
                      icon={Icon.Gear}
                      onAction={() => void openExtensionPreferences()}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section title="Companion MCP">
                    <Action.CopyToClipboard
                      title="Copy MCP Config JSON"
                      content={mcpConfigJson}
                    />
                    <Action.OpenInBrowser
                      title="Open Companion MCP Repository"
                      url={COMPANION_MCP_REPO_URL}
                    />
                    <Action.CopyToClipboard
                      title="Copy X402 USDC Spec JSON"
                      content={x402SpecJson}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section title={`Available Models (${filteredModels.length})`}>
            {filteredModels.map((model) => (
              <List.Item
                key={model.id}
                title={model.id}
                subtitle={model.ownedBy ?? prefs.gatewayType}
                icon={{ source: Icon.Box, tintColor: Color.Blue }}
                detail={
                  <List.Item.Detail
                    markdown={[
                      `# \`${model.id}\``,
                      "",
                      `- **Gateway**: \`${prefs.gatewayType}\``,
                      `- **Endpoint**: \`${probe?.endpoint ?? configuredUrl}\``,
                      `- **Probe Latency**: \`${probe?.latencyMs ?? 0} ms\``,
                    ].join("\n")}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title="Model ID"
                          text={model.id}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Owned By"
                          text={model.ownedBy ?? "gateway"}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Gateway"
                          text={prefs.gatewayType}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="HTTP Status"
                          text={String(probe?.statusCode ?? "N/A")}
                        />
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard
                      title="Copy Model ID"
                      content={model.id}
                    />
                    <Action.CopyToClipboard
                      title="Copy MCP Config JSON"
                      content={mcpConfigJson}
                    />
                    <Action
                      title="Refresh Gateway Probe"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void runProbe()}
                    />
                    <Action.OpenInBrowser
                      title="Open Companion MCP Repository"
                      url={COMPANION_MCP_REPO_URL}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
