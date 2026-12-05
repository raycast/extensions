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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COMPANION_MCP_REPO_URL,
  CatalogModel,
  buildMcpClientConfigJson,
  buildUpgradeMarkdown,
  buildX402SpecJson,
  fetchOpenRouterCatalog,
  findFreeHighContextModels,
  recommendCostOptimalRoute,
} from "./lib/router";

type RouterViewMode =
  "route-compare" | "free-128k" | "free-256k" | "mcp-upgrade";

export default function CostRouterCommand() {
  const prefs = getPreferenceValues<Preferences.CostRouter>();
  const [mode, setMode] = useState<RouterViewMode>("route-compare");
  const [searchText, setSearchText] = useState<string>("");
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadCatalog = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const loaded = await fetchOpenRouterCatalog(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      setModels(loaded);
      await showToast({
        style: Toast.Style.Success,
        title: "OpenRouter Pricing Loaded",
        message: `${loaded.length} models synced`,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      setErrorMsg(message);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Load OpenRouter Pricing",
        message,
      });
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadCatalog]);

  const baselineInput =
    prefs.defaultBaselineModel?.trim() || "anthropic/claude-sonnet-4.5";

  const paidRoute = useMemo(() => {
    if (models.length === 0) return null;
    return recommendCostOptimalRoute(models, {
      baselineModel: baselineInput,
      inputTokens: 8000,
      outputTokens: 2000,
      minContext: 128000,
      allowFree: false,
      allowBatch: false,
      topAlternatives: 8,
    });
  }, [baselineInput, models]);

  const freeRoute = useMemo(() => {
    if (models.length === 0) return null;
    return recommendCostOptimalRoute(models, {
      baselineModel: baselineInput,
      inputTokens: 8000,
      outputTokens: 2000,
      minContext: 128000,
      allowFree: true,
      allowBatch: false,
      topAlternatives: 5,
    });
  }, [baselineInput, models]);

  const freeModels128k = useMemo(
    () => findFreeHighContextModels(models, 128000, searchText, 25),
    [models, searchText],
  );
  const freeModels256k = useMemo(
    () => findFreeHighContextModels(models, 256000, searchText, 25),
    [models, searchText],
  );

  const mcpConfigJson = buildMcpClientConfigJson({
    licenseKey: prefs.mcpProLicenseKey,
  });
  const x402SpecJson = buildX402SpecJson();
  const upgradeMarkdown = buildUpgradeMarkdown(
    paidRoute?.savingPer1kCallsUsd ?? 140,
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Filter models by ID or name..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Select Routing View"
          value={mode}
          onChange={(val) => setMode(val as RouterViewMode)}
        >
          <List.Dropdown.Item
            title="Savings Comparison (8k in / 2k out)"
            value="route-compare"
          />
          <List.Dropdown.Item
            title="Free Text Models (>=128k ctx)"
            value="free-128k"
          />
          <List.Dropdown.Item
            title="Free Text Models (>=256k ctx)"
            value="free-256k"
          />
          <List.Dropdown.Item
            title="MCP Pro & Payment Config"
            value="mcp-upgrade"
          />
        </List.Dropdown>
      }
    >
      {errorMsg ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="OpenRouter Pricing Unavailable"
          description={errorMsg}
          actions={
            <ActionPanel>
              <Action
                title="Retry OpenRouter Sync"
                icon={Icon.ArrowClockwise}
                onAction={() => void loadCatalog()}
              />
              <Action.CopyToClipboard
                title="Copy MCP Pro Config JSON"
                content={mcpConfigJson}
              />
            </ActionPanel>
          }
        />
      ) : null}

      {mode === "route-compare" && paidRoute && freeRoute ? (
        <>
          <List.Section title="Recommended Cost-Optimal Routes">
            <List.Item
              title={paidRoute.recommendedModel}
              subtitle={`Cheapest Paid vs ${paidRoute.baselineModel}`}
              icon={{ source: Icon.Coins, tintColor: Color.Green }}
              accessories={[
                {
                  tag: {
                    value: `Save ${paidRoute.discountPct}%`,
                    color: Color.Green,
                  },
                },
              ]}
              detail={
                <List.Item.Detail
                  markdown={[
                    `# Cheapest Paid Route: \`${paidRoute.recommendedModel}\``,
                    "",
                    `- **Baseline**: \`${paidRoute.baselineModel}\` (**$${paidRoute.baselinePer1kCallsUsd.toFixed(2)}** / 1k calls)`,
                    `- **Recommended**: \`${paidRoute.recommendedModel}\` (**$${paidRoute.recommendedPer1kCallsUsd.toFixed(4)}** / 1k calls)`,
                    `- **Savings**: **$${paidRoute.savingPer1kCallsUsd.toFixed(2)} / 1k calls** (${paidRoute.discountPct}%)`,
                    `- **Fallback Chain**: \`${paidRoute.fallbackChain.join(" -> ")}\``,
                  ].join("\n")}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Workload"
                        text="8,000 in / 2,000 out"
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Baseline / 1k"
                        text={`$${paidRoute.baselinePer1kCallsUsd.toFixed(2)}`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Route / 1k"
                        text={`$${paidRoute.recommendedPer1kCallsUsd.toFixed(4)}`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Saved / 1k"
                        text={`$${paidRoute.savingPer1kCallsUsd.toFixed(2)}`}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Recommended Model ID"
                    content={paidRoute.recommendedModel}
                  />
                  <Action.CopyToClipboard
                    title="Copy Fallback Chain JSON"
                    content={JSON.stringify(paidRoute.fallbackChain, null, 2)}
                  />
                  <Action.CopyToClipboard
                    title="Copy MCP Config JSON"
                    content={mcpConfigJson}
                  />
                  <Action.OpenInBrowser
                    title="Open Companion MCP Repository"
                    url={COMPANION_MCP_REPO_URL}
                  />
                  <Action
                    title="Refresh OpenRouter Pricing"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void loadCatalog()}
                  />
                </ActionPanel>
              }
            />

            <List.Item
              title={freeRoute.recommendedModel}
              subtitle={`$0 High-Context Route vs ${freeRoute.baselineModel}`}
              icon={{ source: Icon.Bolt, tintColor: Color.Blue }}
              accessories={[{ tag: { value: "100% Free", color: Color.Blue } }]}
              detail={
                <List.Item.Detail
                  markdown={[
                    `# Zero-Cost Route: \`${freeRoute.recommendedModel}\``,
                    "",
                    `- **Baseline**: \`${freeRoute.baselineModel}\` (**$${freeRoute.baselinePer1kCallsUsd.toFixed(2)}** / 1k calls)`,
                    `- **Savings**: **$${freeRoute.savingPer1kCallsUsd.toFixed(2)} / 1k calls**`,
                    `- **Fallback Chain**: \`${freeRoute.fallbackChain.join(" -> ")}\``,
                  ].join("\n")}
                />
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Free Model ID"
                    content={freeRoute.recommendedModel}
                  />
                  <Action.CopyToClipboard
                    title="Copy Fallback Chain JSON"
                    content={JSON.stringify(freeRoute.fallbackChain, null, 2)}
                  />
                  <Action.CopyToClipboard
                    title="Copy MCP Pro Config JSON"
                    content={mcpConfigJson}
                  />
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section title="Top Paid Alternatives">
            {paidRoute.alternatives
              .filter(
                (alt) =>
                  !searchText.trim() ||
                  alt.id
                    .toLowerCase()
                    .includes(searchText.trim().toLowerCase()),
              )
              .map((alt) => (
                <List.Item
                  key={alt.id}
                  title={alt.id}
                  subtitle={`${alt.contextLength.toLocaleString()} ctx`}
                  icon={{ source: Icon.Stars, tintColor: Color.Yellow }}
                  accessories={[
                    { text: `$${alt.per1kCallsUsd.toFixed(4)} / 1k` },
                  ]}
                  detail={
                    <List.Item.Detail
                      markdown={[
                        `# \`${alt.id}\``,
                        "",
                        `- **Name**: ${alt.name}`,
                        `- **Context Window**: \`${alt.contextLength.toLocaleString()}\` tokens`,
                        `- **Cost / 1k Calls**: \`$${alt.per1kCallsUsd.toFixed(4)}\``,
                        `- **Saved vs Baseline**: \`$${alt.savingPer1kCallsUsd.toFixed(2)}\` (${alt.discountPct}%)`,
                      ].join("\n")}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard
                        title="Copy Model ID"
                        content={alt.id}
                      />
                      <Action.CopyToClipboard
                        title="Copy MCP Pro Config JSON"
                        content={mcpConfigJson}
                      />
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
        </>
      ) : null}

      {mode === "free-128k" || mode === "free-256k" ? (
        <List.Section
          title={`Free Text Models (${mode === "free-128k" ? ">=128k" : ">=256k"} Context)`}
        >
          {(mode === "free-128k" ? freeModels128k : freeModels256k).map((m) => (
            <List.Item
              key={m.id}
              title={m.id}
              subtitle={m.name}
              icon={{ source: Icon.Gift, tintColor: Color.Green }}
              accessories={[
                {
                  tag: {
                    value: `${Math.round(m.contextLength / 1000)}k ctx`,
                    color: Color.Green,
                  },
                },
              ]}
              detail={
                <List.Item.Detail
                  markdown={[
                    `# \`${m.id}\``,
                    "",
                    `- **Display Name**: ${m.name}`,
                    `- **Context Window**: \`${m.contextLength.toLocaleString()}\` tokens`,
                    `- **Pricing**: \`$0.00 / 1M prompt\`, \`$0.00 / 1M completion\``,
                    `- **Modality**: Text-only output`,
                  ].join("\n")}
                />
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Model ID"
                    content={m.id}
                  />
                  <Action.CopyToClipboard
                    title="Copy MCP Pro Config JSON"
                    content={mcpConfigJson}
                  />
                  <Action
                    title="Refresh OpenRouter Pricing"
                    icon={Icon.ArrowClockwise}
                    onAction={() => void loadCatalog()}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}

      {mode === "mcp-upgrade" ? (
        <List.Section title="MCP Pro Configuration & Payment Rails">
          <List.Item
            title="Copy Claude / Cursor MCP Pro Config"
            subtitle="llm-cost-router-mcp (stdio JSON-RPC)"
            icon={{ source: Icon.Terminal, tintColor: Color.Purple }}
            detail={
              <List.Item.Detail
                markdown={`\`\`\`json\n${mcpConfigJson}\n\`\`\``}
              />
            }
            actions={
              <ActionPanel>
                <Action.CopyToClipboard
                  title="Copy MCP Pro Config JSON"
                  content={mcpConfigJson}
                />
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={() => void openExtensionPreferences()}
                />
              </ActionPanel>
            }
          />
          <List.Item
            title="Companion MCP Server & Licensing"
            subtitle="Open-source llm-cost-router-mcp (MIT)"
            icon={{ source: Icon.Globe, tintColor: Color.Green }}
            detail={<List.Item.Detail markdown={upgradeMarkdown} />}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Companion MCP Repository"
                  url={COMPANION_MCP_REPO_URL}
                />
                <Action.CopyToClipboard
                  title="Copy Companion MCP URL"
                  content={COMPANION_MCP_REPO_URL}
                />
                <Action.CopyToClipboard
                  title="Copy X402 USDC Spec JSON"
                  content={x402SpecJson}
                />
              </ActionPanel>
            }
          />
          <List.Item
            title="x402 Native USDC (X Layer Primary + Base Fallback)"
            subtitle="0.01 USDC per 100 extra agent calls"
            icon={{ source: Icon.Link, tintColor: Color.Blue }}
            detail={
              <List.Item.Detail
                markdown={`\`\`\`json\n${x402SpecJson}\n\`\`\``}
              />
            }
            actions={
              <ActionPanel>
                <Action.CopyToClipboard
                  title="Copy X402 USDC Spec JSON"
                  content={x402SpecJson}
                />
                <Action.CopyToClipboard
                  title="Copy MCP Config JSON"
                  content={mcpConfigJson}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
    </List>
  );
}
