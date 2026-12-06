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
import { useMemo, useRef, useState } from "react";
import {
  COMPANION_MCP_REPO_URL,
  DEFAULT_PAYHIP_CHECKOUT_URL,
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
  const abortable = useRef<AbortController | null>(null);

  const {
    data: models = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async () => fetchOpenRouterCatalog(abortable.current?.signal),
    [],
    {
      abortable,
      keepPreviousData: true,
      failureToastOptions: {
        title: "Failed to Load OpenRouter Pricing",
      },
    },
  );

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
    paidRoute?.baselineFound ? paidRoute.savingPer1kCallsUsd : 140,
  );
  const showErrorEmptyView = Boolean(
    error && models.length === 0 && mode !== "mcp-upgrade",
  );
  const showBaselineNotFoundView = Boolean(
    !showErrorEmptyView &&
    mode === "route-compare" &&
    paidRoute &&
    !paidRoute.baselineFound,
  );
  const hasZeroCostFreeRoute = Boolean(
    freeRoute?.baselineFound &&
    freeRoute.recommendedCallUsd === 0 &&
    freeRoute.recommendedIsFree,
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!showErrorEmptyView && !showBaselineNotFoundView}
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
      {showErrorEmptyView && error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="OpenRouter Pricing Unavailable"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry OpenRouter Sync"
                icon={Icon.ArrowClockwise}
                onAction={() => revalidate()}
              />
              <Action.CopyToClipboard
                title="Copy MCP Pro Config JSON"
                content={mcpConfigJson}
                concealed={true}
              />
            </ActionPanel>
          }
        />
      ) : null}

      {showBaselineNotFoundView && paidRoute && !paidRoute.baselineFound ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Baseline Model Not Found"
          description={paidRoute.error}
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={() => void openExtensionPreferences()}
              />
              <Action
                title="Refresh OpenRouter Pricing"
                icon={Icon.ArrowClockwise}
                onAction={() => revalidate()}
              />
              <Action.CopyToClipboard
                title="Copy MCP Pro Config JSON"
                content={mcpConfigJson}
                concealed={true}
              />
            </ActionPanel>
          }
        />
      ) : null}

      {!showErrorEmptyView &&
      mode === "route-compare" &&
      paidRoute?.baselineFound &&
      freeRoute?.baselineFound ? (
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
                    concealed={true}
                  />
                  <Action.OpenInBrowser
                    title="Open Companion MCP Repository"
                    url={COMPANION_MCP_REPO_URL}
                  />
                  <Action
                    title="Refresh OpenRouter Pricing"
                    icon={Icon.ArrowClockwise}
                    onAction={() => revalidate()}
                  />
                </ActionPanel>
              }
            />

            {hasZeroCostFreeRoute ? (
              <List.Item
                title={freeRoute.recommendedModel}
                subtitle={`$0 High-Context Route vs ${freeRoute.baselineModel}`}
                icon={{ source: Icon.Bolt, tintColor: Color.Blue }}
                accessories={[
                  { tag: { value: "100% Free", color: Color.Blue } },
                ]}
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
                      concealed={true}
                    />
                  </ActionPanel>
                }
              />
            ) : (
              <List.Item
                title="No matching $0 free model available"
                subtitle={`No >=128k text-only $0 model vs ${paidRoute.baselineModel}`}
                icon={{ source: Icon.Info, tintColor: Color.SecondaryText }}
                accessories={[
                  { tag: { value: "Unavailable", color: Color.SecondaryText } },
                ]}
                detail={
                  <List.Item.Detail
                    markdown={[
                      "# No matching $0 free model available",
                      "",
                      `- **Baseline**: \`${paidRoute.baselineModel}\` (**$${paidRoute.baselinePer1kCallsUsd.toFixed(2)}** / 1k calls)`,
                      "- **Requirements**: `>=128,000` context, text-only output, `$0` prompt and completion pricing",
                      "- **Status**: No OpenRouter model currently satisfies all free-route constraints.",
                    ].join("\n")}
                  />
                }
                actions={
                  <ActionPanel>
                    <Action
                      title="Refresh OpenRouter Pricing"
                      icon={Icon.ArrowClockwise}
                      onAction={() => revalidate()}
                    />
                    <Action
                      title="Open Extension Preferences"
                      icon={Icon.Gear}
                      onAction={() => void openExtensionPreferences()}
                    />
                    <Action.CopyToClipboard
                      title="Copy MCP Pro Config JSON"
                      content={mcpConfigJson}
                      concealed={true}
                    />
                  </ActionPanel>
                }
              />
            )}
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
                        concealed={true}
                      />
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
        </>
      ) : null}

      {!showErrorEmptyView && (mode === "free-128k" || mode === "free-256k") ? (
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
                    concealed={true}
                  />
                  <Action
                    title="Refresh OpenRouter Pricing"
                    icon={Icon.ArrowClockwise}
                    onAction={() => revalidate()}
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
                  concealed={true}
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
                <Action.OpenInBrowser
                  title="Open Pro License Page"
                  url={DEFAULT_PAYHIP_CHECKOUT_URL}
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
                  concealed={true}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
    </List>
  );
}
