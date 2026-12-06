import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  COMPANION_MCP_REPO_URL,
  GatewayType,
  buildMcpClientConfigJson,
  buildX402SpecJson,
  probeOpenAiGateway,
} from "./lib/router";

export default function GatewayStatusCommand() {
  const prefs = getPreferenceValues<Preferences.GatewayStatus>();
  const normalizedGatewayUrl = prefs.gatewayBaseUrl?.trim() ?? "";
  const gatewayType: GatewayType = prefs.gatewayType ?? "sub2api";
  const [searchText, setSearchText] = useState<string>("");
  const abortable = useRef<AbortController | null>(null);

  const {
    data: probe,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (baseUrl: string, gwType: GatewayType, apiKey?: string) => {
      const signal = abortable.current?.signal;
      const result = await probeOpenAiGateway({
        baseUrl,
        apiKey,
        gatewayType: gwType,
        timeoutMs: 6000,
        signal,
      });
      if (signal?.aborted) {
        const abortErr = new Error("Request cancelled");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      if (!result.ok) {
        throw new Error(result.error ?? "Unable to reach /v1/models");
      }
      return result;
    },
    [normalizedGatewayUrl, gatewayType, prefs.gatewayApiKey],
    {
      abortable,
      execute: Boolean(normalizedGatewayUrl),
      keepPreviousData: true,
      failureToastOptions: {
        title: "Gateway Probe Failed",
      },
    },
  );

  const mcpConfigJson = buildMcpClientConfigJson({
    licenseKey: prefs.mcpProLicenseKey,
  });
  const x402SpecJson = buildX402SpecJson();

  const query = searchText.trim().toLowerCase();
  const filteredModels = (probe?.models ?? []).filter((m) =>
    query ? m.id.toLowerCase().includes(query) : true,
  );

  const isHealthy = Boolean(probe?.ok && !error);
  const isStaleError = Boolean(probe && error);

  const healthTag = isStaleError
    ? { value: "Outage (Stale Cache)", color: Color.Red }
    : probe
      ? probe.ok
        ? { value: `${probe.latencyMs} ms`, color: Color.Green }
        : {
            value: probe.statusCode
              ? `HTTP ${probe.statusCode}`
              : "Unreachable",
            color: Color.Red,
          }
      : { value: "Probing...", color: Color.Yellow };

  const summaryMarkdown = probe
    ? [
        `# ${gatewayType} Gateway Pulse`,
        "",
        isStaleError && error
          ? `- **Status**: Error (\`${error.message}\`) — showing stale cached models from \`${probe.checkedAtIso}\``
          : `- **Status**: ${isHealthy ? "Healthy (`200 OK`)" : `Error (\`${probe.error ?? "Unknown"}\`)`}`,
        `- **Endpoint**: \`${probe.endpoint}\``,
        `- **Latency**: \`${probe.latencyMs} ms\`${isStaleError ? " (cached)" : ""}`,
        `- **Models Available**: \`${probe.modelCount}\`${isStaleError ? " (cached)" : ""}`,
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
      isLoading={Boolean(normalizedGatewayUrl) && isLoading}
      isShowingDetail={Boolean(normalizedGatewayUrl && probe)}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Filter gateway models by ID (e.g. claude, gpt, deepseek)..."
    >
      {!normalizedGatewayUrl ? (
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
                concealed={true}
              />
            </ActionPanel>
          }
        />
      ) : error && !probe ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Gateway Probe Failed"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Refresh Gateway Probe"
                icon={Icon.ArrowClockwise}
                onAction={() => revalidate()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={() => void openExtensionPreferences()}
              />
              <Action.CopyToClipboard
                title="Copy MCP Config JSON"
                content={mcpConfigJson}
                concealed={true}
              />
            </ActionPanel>
          }
        />
      ) : probe ? (
        <>
          <List.Section title="Gateway Health">
            <List.Item
              title={`${gatewayType} Pulse`}
              subtitle={
                isStaleError && error
                  ? `${probe.endpoint} — ${error.message}`
                  : probe.endpoint
              }
              icon={{
                source: isHealthy ? Icon.CheckCircle : Icon.ExclamationMark,
                tintColor: isHealthy
                  ? Color.Green
                  : isStaleError
                    ? Color.Red
                    : Color.Orange,
              }}
              accessories={[
                { tag: healthTag },
                { text: `${probe.modelCount} models` },
              ]}
              detail={<List.Item.Detail markdown={summaryMarkdown} />}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Gateway">
                    <Action
                      title="Refresh Gateway Probe"
                      icon={Icon.ArrowClockwise}
                      onAction={() => revalidate()}
                    />
                    <Action.CopyToClipboard
                      title="Copy Endpoint URL"
                      content={probe.endpoint}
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
                      concealed={true}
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

          <List.Section
            title={
              error
                ? `Cached Models — Stale (${filteredModels.length})`
                : `Available Models (${filteredModels.length})`
            }
          >
            {filteredModels.map((model) => (
              <List.Item
                key={model.id}
                title={model.id}
                subtitle={model.ownedBy ?? gatewayType}
                icon={{ source: Icon.Box, tintColor: Color.Blue }}
                detail={
                  <List.Item.Detail
                    markdown={[
                      `# \`${model.id}\``,
                      "",
                      `- **Gateway**: \`${gatewayType}\``,
                      `- **Endpoint**: \`${probe.endpoint}\``,
                      `- **Probe Latency**: \`${probe.latencyMs} ms\`${isStaleError ? " (cached)" : ""}`,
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
                          text={gatewayType}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="HTTP Status"
                          text={
                            isStaleError
                              ? `Outage (cached ${probe.statusCode ?? "N/A"})`
                              : String(probe.statusCode ?? "N/A")
                          }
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
                      concealed={true}
                    />
                    <Action
                      title="Refresh Gateway Probe"
                      icon={Icon.ArrowClockwise}
                      onAction={() => revalidate()}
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
      ) : null}
    </List>
  );
}
