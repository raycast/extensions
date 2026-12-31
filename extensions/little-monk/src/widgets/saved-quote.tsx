import { Action, ActionPanel, Cache, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useState } from "react";
import { pickSavedPassage } from "../lib/format";
import { useSnapshot } from "../lib/use-snapshot";
import { OpenLittleMonkAction, WidgetAuthOrErrorActions, safeLaunchCommand } from "../lib/widget-helpers";

const OFFSET_KEY = "saved-quote-offset.v1";
const cache = new Cache();

function readOffset(): number {
  const raw = cache.get(OFFSET_KEY);
  const parsed = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function SavedQuoteWidget() {
  const { filter = "all" } = getPreferenceValues<Preferences.Widgets.SavedQuote>();
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot({
    refreshIntervalMs: 5 * 60_000,
  });
  const [offset, setOffset] = useState<number>(() => readOffset());

  const passages = status === "ready" ? (snapshot?.savedPassages ?? []) : [];
  const passage = status === "ready" ? pickSavedPassage(passages, filter, Date.now(), offset) : null;

  function nextPassage() {
    const next = offset + 1;
    cache.set(OFFSET_KEY, String(next));
    setOffset(next);
  }

  if (status !== "ready") {
    const title =
      status === "signed_out"
        ? "Signed out"
        : status === "pro_required"
          ? "Little Monk Pro required"
          : "Couldn't load quotes";
    const subtitle =
      status === "signed_out"
        ? "Press Enter to sign in to Little Monk"
        : status === "pro_required"
          ? "Cloud sync and Raycast need Pro"
          : (errorMessage ?? "Check your connection and retry");

    return (
      <Widget.Status
        isLoading={isLoading}
        title={title}
        subtitle={subtitle}
        actions={<WidgetAuthOrErrorActions status={status} onSignIn={signInAndRefresh} onRefresh={refresh} />}
      />
    );
  }

  if (!passage) {
    const hasAnyPassages = passages.length > 0;
    return (
      <Widget.Status
        isLoading={isLoading}
        title={filter === "favorites" && hasAnyPassages ? "No favorite quotes yet" : "No saved quotes yet"}
        subtitle={
          filter === "favorites" && hasAnyPassages
            ? "Switch widget to All Quotes & Highlights or heart one in Little Monk"
            : "Save a quote or highlight in Captures"
        }
        actions={
          <ActionPanel>
            <Action
              title="Quick Capture"
              icon={Icon.Plus}
              onAction={() => safeLaunchCommand("quick-capture", "Couldn't open Quick Capture")}
            />
            <OpenLittleMonkAction title="Open Captures" destination={{ kind: "capture" }} useNativeApp={useNativeApp} />
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
          </ActionPanel>
        }
      />
    );
  }

  const subtitle = passage.credit || (passage.isHighlight ? "Saved highlight" : "Saved quote");
  const copyText = passage.credit ? `"${passage.text}" — ${passage.credit}` : passage.text;

  return (
    <Widget.Status
      isLoading={isLoading}
      title={passage.text}
      subtitle={subtitle}
      actions={
        <ActionPanel>
          <Action
            title="Read Quote"
            icon={Icon.QuotationMarks}
            onAction={() => safeLaunchCommand("saved-quotes", "Couldn't open Saved Quotes", { selectedId: passage.id })}
          />
          <Action.CopyToClipboard title="Copy Quote" content={copyText} />
          {passages.length > 1 ? <Action title="Next Saved Quote" icon={Icon.Shuffle} onAction={nextPassage} /> : null}
          <OpenLittleMonkAction
            title="Open in Captures"
            destination={{ kind: "saved-capture", id: passage.id }}
            useNativeApp={useNativeApp}
            icon={Icon.Book}
          />
          <Action
            title="Quick Capture"
            icon={Icon.Plus}
            onAction={() => safeLaunchCommand("quick-capture", "Couldn't open Quick Capture")}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    />
  );
}
