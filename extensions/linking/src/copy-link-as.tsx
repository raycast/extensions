import { Action, ActionPanel, getPreferenceValues, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useEffect, useState } from "react";
import { capture } from "./adapters";
import { NetEaseLinkNeeded, netEaseShare } from "./adapters/netease";
import { officeAppLink, officeWebLink } from "./adapters/office";
import { oneDriveLink } from "./adapters/onedrive";
import CodexChatPicker from "./codex-chat-picker";
import { Format, formatLinks } from "./format";
import { errorMessage, Link } from "./link";
import { openCopiedLink } from "./open-link";

type Choice = { id: Format; title: string; icon: Icon; targets: Link[]; text?: string; message?: string };

export function choices(links: Link[], settings: Preferences): Choice[] {
  const first = links[0];
  if (!first) return [];
  const options: Choice[] = [];
  function add(targets: Link[], id: Format, title: string, icon: Icon) {
    const option: Choice = { id, title, icon, targets };
    try {
      option.text = formatLinks(targets, id, settings);
    } catch (error) {
      option.message = errorMessage(error);
    }
    // A custom template can ignore the destination, for example when it uses only {relativeUrl}.
    if (id === "markdown" && options.some((other) => other.id === id && other.text === option.text)) return;
    options.push(option);
  }
  function pair(targets: Link[], raw: string, markdown: string) {
    add(targets, "raw", raw, Icon.Link);
    add(targets, "markdown", markdown, Icon.Document);
  }
  if (first.kind === "project") {
    pair(links, "Project Link", "Project Markdown");
    if (first.activeFile) pair([first.activeFile], "Active File Link", "Active File Markdown");
    return options;
  }
  const local = links.every((link) => link.url.startsWith("file:"));
  const raycast = links.filter((link) => link.url.startsWith("raycast:"));
  let raw = "Native Link";
  if (raycast.length) raw = raycast.length === links.length ? "Raycast Link" : "Link";
  else if (local) raw = "Local File URL";
  else if (first.kind === "photo") raw = "Photo Link for Mac";
  else if (links.every((link) => link.url.startsWith("https:")) && first.kind !== "selection") raw = "HTTPS Link";

  pair(links, raw, local ? "Local Markdown" : "Markdown");
  function alternative(targets: (Link | undefined)[], label: string) {
    if (!targets.every((target) => target !== undefined)) return;
    if (targets.some((target, i) => target.url !== links[i].url)) pair(targets, label + " Link", label + " Markdown");
  }
  const web = links.map((link) =>
    link.kind === "item" && link.webUrl ? { ...link, url: link.webUrl } : officeWebLink(link, settings),
  );
  alternative(web, "HTTPS");
  alternative(
    web.map((target) => target && officeAppLink(target)),
    "Office App",
  );
  const compatible = links.map((link) => {
    if (link.url.startsWith("raycast:")) return link;
    return link.raycastUrl ? { ...link, url: link.raycastUrl } : oneDriveLink(link);
  });
  alternative(compatible, local ? "Cross-Mac Raycast" : "Raycast");
  if (first.kind === "selection") add(links, "page", "Original Page URL", Icon.Globe);
  if (first.kind === "photo") add(links, "photoSearch", "Photos Search for iPad", Icon.MagnifyingGlass);
  return options;
}

function preview(text: string) {
  // Keep the preview literal, even if a title or a template contains Markdown images.
  return text.replace(/^/gm, "    ");
}

function LinkActions({ title, text }: { title?: string; text?: string }) {
  return (
    <ActionPanel>
      {text && <Action.CopyToClipboard title={`Copy ${title}`} content={text} />}
      <Action title="Configure Linking" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <Action.Push title="Choose a Codex Chat" icon={Icon.Message} target={<CodexChatPicker />} />
      <Action title="Open Link from Clipboard" icon={Icon.Clipboard} onAction={openCopiedLink} />
    </ActionPanel>
  );
}

export default function Command() {
  const settings = getPreferenceValues<Preferences>();
  const [captured, setCaptured] = useState<Link[]>();
  const [paste, setPaste] = useState<string>();
  const [failure, setFailure] = useState<string>();
  useEffect(() => {
    capture(settings.relativeBase).then(
      (links) => {
        if (links.length) setCaptured(links);
        else setFailure("Select an item and try again.");
      },
      (error) => {
        if (error instanceof NetEaseLinkNeeded) setPaste("");
        else setFailure(errorMessage(error));
      },
    );
  }, [settings.relativeBase]);
  const pasted = paste && netEaseShare(paste);
  const links = pasted ? [pasted] : captured;

  return (
    <List
      isLoading={!links && !failure && paste === undefined}
      isShowingDetail={!!links}
      filtering={paste === undefined}
      onSearchTextChange={paste === undefined ? undefined : setPaste}
      searchBarPlaceholder={paste === undefined ? "Choose a format" : "Paste a NetEase Music link or share text"}
    >
      {paste !== undefined && !pasted && (
        <List.EmptyView
          icon={Icon.Link}
          actions={<LinkActions />}
          title={paste ? "No Exact NetEase Link Found" : "Paste a NetEase Music Link"}
          description="Use Copy Link in NetEase Music and paste the full link here. A song title alone cannot identify the recording."
        />
      )}
      {failure && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Copy Link"
          description={failure}
          actions={<LinkActions />}
        />
      )}
      {links && (
        <List.Section title={links.length === 1 ? links[0].app : `${links.length} items in ${links[0].app}`}>
          {choices(links, settings).map(({ title, icon, targets, text, message }) => (
            <List.Item
              key={title}
              icon={text ? icon : Icon.ExclamationMark}
              title={title}
              subtitle={links[0].kind === "project" ? targets[0].title : undefined}
              detail={<List.Item.Detail markdown={preview(text || message || "")} />}
              actions={<LinkActions title={title} text={text} />}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
