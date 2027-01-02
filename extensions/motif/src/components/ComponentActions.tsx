import { Action, ActionPanel, Clipboard, Icon, Keyboard, closeMainWindow, showHUD } from "@raycast/api";
import { ReactNode } from "react";
import { motif } from "../lib/cli";
import { licenceSummary } from "../lib/licence";
import { openMotif, useMotifApp } from "../lib/motif-app";
import { agentPrompt, isCutShort, sourceFiles, sourceText } from "../lib/prompt";
import { withToast } from "../lib/toast";
import type { Card, SourceResponse } from "../lib/types";
import { ComponentDetail } from "./ComponentDetail";
import { SourceView } from "./SourceView";

interface Props {
  card: Card;
  /** The view these actions belong to, which then does not offer to open itself. */
  within?: "details" | "source";
  /** The item has a `quickLook` path, so ⌘Y can play its clip. */
  quickLook?: boolean;
  /** The component's source, when the view has already read it. */
  source?: SourceResponse;
  /** Called after the component changed, for example after starring it. */
  onChange?: () => void;
  /** Called with the confirmed favorite state after toggling, for immediate view updates. */
  onFavouriteChange?: (favourite: boolean) => void;
  /** Sections before the shared ones. Their first action is the one Enter runs. */
  before?: ReactNode;
  /** Sections after the shared ones. */
  children?: ReactNode;
}

/** The actions every component has, in the same order in every view. */
export function ComponentActions({
  card,
  within,
  quickLook = false,
  source,
  onChange,
  onFavouriteChange,
  before,
  children,
}: Props) {
  const inApp = useMotifApp();
  const readSource = async () => {
    const read = source ?? (await motif<SourceResponse>(["source", card.id]));
    if (sourceFiles(read).length === 0) throw new Error("None of its files can be read as text.");
    return read;
  };

  return (
    <ActionPanel title={card.name}>
      {before}
      {card.available && (
        <>
          <ActionPanel.Section>
            <Action
              title={inApp ? "Open in Motif" : "Open in Gallery"}
              icon={Icon.AppWindow}
              shortcut={{ modifiers: ["cmd"], key: "g" }}
              onAction={() => openMotif(card.id)}
            />
            {within !== "details" && (
              <Action.Push
                title="Show Details"
                icon={Icon.Sidebar}
                target={<ComponentDetail card={card} onChange={onChange} />}
              />
            )}
            {quickLook && card.preview && (
              <Action.ToggleQuickLook
                title="Play Clip"
                icon={Icon.Play}
                shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
              />
            )}
            <Action
              title={card.favourite ? "Remove from Favorites" : "Add to Favorites"}
              icon={card.favourite ? Icon.StarDisabled : Icon.Star}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              onAction={() => setFavourite(card, !card.favourite, onChange, onFavouriteChange)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Source">
            <Action
              title="Copy Source"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => copySource(card, readSource)}
            />
            <Action
              title="Paste Source"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={() => pasteSource(card, readSource)}
            />
            {within !== "source" && (
              <Action.Push
                title="View Source"
                icon={Icon.Code}
                // The rule's list is out of date: in @raycast/api, Duplicate is ⌘D.
                // eslint-disable-next-line @raycast/prefer-common-shortcut
                shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
                target={<SourceView card={card} onChange={onChange} />}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Coding Agent">
            <Action.CopyToClipboard
              title="Copy Prompt for Agent"
              icon={Icon.Stars}
              content={agentPrompt(card)}
              shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
            />
            <Action
              title="Copy Prompt with Source"
              icon={Icon.Document}
              shortcut={{ modifiers: ["cmd", "opt"], key: "a" }}
              onAction={() => copyPrompt(card, readSource)}
            />
          </ActionPanel.Section>
        </>
      )}
      <ActionPanel.Section title="Links">
        {card.demoUrl && (
          <Action.OpenInBrowser title="Open Demo Page" url={card.demoUrl} shortcut={Keyboard.Shortcut.Common.Open} />
        )}
        {card.upstreamUrl && (
          <>
            <Action.OpenInBrowser
              title="Open Source on the Web"
              icon={Icon.CodeBlock}
              url={card.upstreamUrl}
              shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            />
            <Action.CopyToClipboard
              title="Copy Source Link"
              icon={Icon.Link}
              content={card.upstreamUrl}
              shortcut={{ modifiers: ["cmd", "opt"], key: "l" }}
            />
            <Action.CopyToClipboard
              title="Copy Markdown Link"
              icon={Icon.Link}
              content={`[${card.name} (${card.library})](${card.upstreamUrl})`}
              shortcut={{ modifiers: ["cmd", "ctrl"], key: "l" }}
            />
          </>
        )}
        <Action.CopyToClipboard
          title="Copy Component ID"
          content={card.id}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
      </ActionPanel.Section>
      {children}
    </ActionPanel>
  );
}

type ReadSource = () => Promise<SourceResponse>;

const READ_FAILED = "Could not read the source";

function copySource(card: Card, read: ReadSource) {
  return withToast(`Reading ${card.name}`, READ_FAILED, async () => {
    const source = await read();
    await Clipboard.copy(sourceText(source));
    const files = sourceFiles(source);
    const copied = files.length === 1 ? files[0].label : `${files.length} files`;
    return {
      title: `Copied ${copied}${isCutShort(source) ? ", cut short" : ""}`,
      message: licenceSummary(card),
    };
  });
}

function pasteSource(card: Card, read: ReadSource) {
  return withToast(`Reading ${card.name}`, READ_FAILED, async () => {
    const source = await read();
    await closeMainWindow();
    await Clipboard.paste(sourceText(source));
    if (isCutShort(source)) await showHUD("Pasted, but the source is cut short");
  });
}

function copyPrompt(card: Card, read: ReadSource) {
  return withToast(`Reading ${card.name}`, READ_FAILED, async () => {
    const source = await read();
    await Clipboard.copy(agentPrompt(card, source));
    return {
      title: `Copied prompt with source${isCutShort(source) ? ", cut short" : ""}`,
      message: licenceSummary(card),
    };
  });
}

function setFavourite(
  card: Card,
  favourite: boolean,
  onChange?: () => void,
  onFavouriteChange?: (favourite: boolean) => void,
) {
  const change = favourite ? `Adding ${card.name} to favorites` : `Removing ${card.name} from favorites`;
  return withToast(change, "Could not update favorites", async () => {
    await motif(["fav", favourite ? "add" : "remove", card.id]);
    if (onFavouriteChange) onFavouriteChange(favourite);
    else onChange?.();
    return { title: favourite ? `Added ${card.name} to favorites` : `Removed ${card.name} from favorites` };
  });
}
