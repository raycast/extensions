import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { PRICING_URL } from "./lib/config";
import { clearStoredTokens } from "./lib/oauth";
import { useSnapshot } from "./lib/use-snapshot";
import { OpenLittleMonkAction, safeLaunchCommand } from "./lib/widget-helpers";

type FilterValue = "all" | "favorites";

interface SavedQuotesLaunchContext {
  selectedId?: string;
}

function escapeBlockquote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function previewTitle(text: string): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  return singleLine.length > 68 ? `${singleLine.slice(0, 67)}…` : singleLine;
}

export default function SavedQuotesCommand(props: LaunchProps<{ launchContext?: SavedQuotesLaunchContext }>) {
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot({
    refreshIntervalMs: 0,
  });
  const [filter, setFilter] = useState<FilterValue>("all");
  const [selectedId, setSelectedId] = useState<string | undefined>(props.launchContext?.selectedId);
  const appliedLaunchSelection = useRef(false);

  const allPassages = snapshot?.savedPassages ?? [];
  const passages = filter === "favorites" ? allPassages.filter((p) => p.isFavorite) : allPassages;

  useEffect(() => {
    const requested = props.launchContext?.selectedId;
    if (!requested || appliedLaunchSelection.current || passages.length === 0) return;
    if (passages.some((p) => p.id === requested)) {
      setSelectedId(requested);
      appliedLaunchSelection.current = true;
    }
  }, [props.launchContext?.selectedId, passages]);

  async function handleSignOut() {
    try {
      await clearStoredTokens();
      await showToast({ style: Toast.Style.Success, title: "Signed out of Little Monk" });
      await refresh();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't sign out" });
    }
  }

  if (status === "signed_out") {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.Person}
          title="Sign in to Little Monk"
          description="Connect your Little Monk Pro account to read your saved quotes and highlights."
          actions={
            <ActionPanel>
              <Action title="Sign in to Little Monk" icon={Icon.Person} onAction={signInAndRefresh} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status === "pro_required") {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.Star}
          title="Little Monk Pro Required"
          description={errorMessage ?? "Cloud sync, web access, and Raycast require Little Monk Pro."}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="View Little Monk Pro" url={PRICING_URL} icon={Icon.Star} />
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
              <Action title="Log out" icon={Icon.Logout} onAction={handleSignOut} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status === "error" && !snapshot) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't Load Saved Quotes"
          description={errorMessage ?? "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
              <Action title="Log out" icon={Icon.Logout} onAction={handleSignOut} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const commonActions = (
    <ActionPanel.Section title="Little Monk">
      <Action
        title="Quick Capture"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() => safeLaunchCommand("quick-capture", "Couldn't open Quick Capture")}
      />
      <OpenLittleMonkAction title="Open Captures" destination={{ kind: "capture" }} useNativeApp={useNativeApp} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <Action title="Log out" icon={Icon.Logout} onAction={handleSignOut} />
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={passages.length > 0}
      selectedItemId={selectedId}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
      searchBarPlaceholder="Search saved quotes and highlights..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Passages" value={filter} onChange={(next) => setFilter(next as FilterValue)}>
          <List.Dropdown.Item title="All Quotes & Highlights" value="all" />
          <List.Dropdown.Item title="Favorites Only" value="favorites" />
        </List.Dropdown>
      }
    >
      {passages.map((passage) => {
        const copyText = passage.credit ? `"${passage.text}" — ${passage.credit}` : passage.text;
        const kindLabel = passage.isHighlight ? "Highlight" : "Quote";
        const markdown = passage.credit
          ? `${escapeBlockquote(passage.text)}\n\n— **${passage.credit}**`
          : escapeBlockquote(passage.text);

        return (
          <List.Item
            key={passage.id}
            id={passage.id}
            title={previewTitle(passage.text)}
            keywords={passage.credit ? [passage.credit, kindLabel, passage.text] : [kindLabel, passage.text]}
            icon={
              passage.isFavorite
                ? { source: Icon.Heart, tintColor: Color.Orange }
                : passage.isHighlight
                  ? { source: Icon.Highlight, tintColor: Color.Yellow }
                  : { source: Icon.QuotationMarks, tintColor: Color.SecondaryText }
            }
            detail={
              <List.Item.Detail
                markdown={markdown}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Kind" text={kindLabel} />
                    {passage.credit ? <List.Item.Detail.Metadata.Label title="Credit" text={passage.credit} /> : null}
                    {passage.isFavorite ? (
                      <List.Item.Detail.Metadata.TagList title="Status">
                        <List.Item.Detail.Metadata.TagList.Item text="Favorite" color={Color.Orange} />
                      </List.Item.Detail.Metadata.TagList>
                    ) : null}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Quote" content={copyText} />
                <OpenLittleMonkAction
                  title="Open in Captures"
                  destination={{ kind: "saved-capture", id: passage.id }}
                  useNativeApp={useNativeApp}
                  icon={Icon.Book}
                />
                {commonActions}
              </ActionPanel>
            }
          />
        );
      })}

      {passages.length === 0 ? (
        <List.EmptyView
          icon={Icon.QuotationMarks}
          title={filter === "favorites" && allPassages.length > 0 ? "No Favorite Quotes Yet" : "No Saved Quotes Yet"}
          description={
            filter === "favorites" && allPassages.length > 0
              ? "Switch to All Quotes & Highlights or heart a quote in Little Monk."
              : "Save a quote or highlight using Quick Capture or in Little Monk Captures."
          }
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : null}
    </List>
  );
}
