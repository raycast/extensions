import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { getIconDetails } from "../lib/api";
import { useRecentIcons } from "../lib/hooks";
import {
  copyAttribution,
  copyDataURI,
  copyPNG,
  copySVG,
  copySVGFile,
  downloadFile,
  downloadSVG,
  pasteSVG,
} from "../lib/icon-actions";
import { formatName, type IconRef, type IconSet, iconPageURL, svgURL } from "../lib/icons";
import { IconDetail } from "./icon-detail";
import { SetIcons } from "./set-icons";

// In the order shown; the one chosen in the preferences goes first.
const mainActions: {
  id: Preferences["primaryAction"];
  title: string;
  icon: Icon;
  shortcut: Keyboard.Shortcut;
  run: (icon: IconRef) => Promise<boolean>;
}[] = [
  {
    id: "copy-svg",
    title: "Copy SVG",
    icon: Icon.Clipboard,
    shortcut: Keyboard.Shortcut.Common.Copy,
    run: copySVG,
  },
  {
    id: "paste-svg",
    title: "Paste SVG",
    icon: Icon.Text,
    shortcut: { macOS: { modifiers: ["cmd", "shift"], key: "v" }, Windows: { modifiers: ["ctrl", "shift"], key: "v" } },
    run: pasteSVG,
  },
  {
    id: "copy-png",
    title: "Copy PNG",
    icon: Icon.Image,
    shortcut: { macOS: { modifiers: ["cmd", "shift"], key: "i" }, Windows: { modifiers: ["ctrl", "shift"], key: "i" } },
    run: copyPNG,
  },
  {
    id: "download-svg",
    title: "Download SVG",
    icon: Icon.Download,
    shortcut: Keyboard.Shortcut.Common.Save,
    run: downloadSVG,
  },
];

interface IconActionPanelProps {
  icon: IconRef;
  set: IconSet | undefined;
  insideSet?: boolean;
  /** Whether the icon's details are already open. */
  insideDetail?: boolean;
}

export function IconActionPanel({ icon, set, insideSet, insideDetail }: IconActionPanelProps) {
  const { rememberIcon } = useRecentIcons();
  const { primaryAction } = getPreferenceValues<Preferences>();
  const sortedActions = mainActions.toSorted((a, b) => Number(b.id === primaryAction) - Number(a.id === primaryAction));
  const use = async (action: Promise<boolean>) => {
    if (await action) rememberIcon(icon);
  };
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {sortedActions.map(({ id, run, ...props }) => (
          <Action key={id} {...props} onAction={() => use(run(icon))} />
        ))}
        <DownloadMenu icon={icon} onDownload={(format, url) => use(downloadFile(icon, format, url))} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action title="Copy SVG File" icon={Icon.Document} onAction={() => use(copySVGFile(icon))} />
        <Action title="Copy Data URI" icon={Icon.Code} onAction={() => use(copyDataURI(icon))} />
        <Action title="Copy Attribution" icon={Icon.Person} onAction={() => use(copyAttribution(icon))} />
        <Action.CopyToClipboard
          title="Copy SVG URL"
          icon={Icon.Link}
          content={svgURL(icon)}
          onCopy={() => rememberIcon(icon)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {!insideDetail && (
          <Action.Push
            title="Show License Details"
            icon={Icon.Info}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
            target={<IconDetail icon={icon} set={set} insideSet={insideSet} />}
          />
        )}
        {set && !insideSet && (
          <Action.Push
            title={`Browse ${set.name}`}
            icon={Icon.AppWindowGrid3x3}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
            target={<SetIcons set={set} />}
          />
        )}
        <Action.OpenInBrowser
          title="Open on Iconbolt"
          url={iconPageURL(icon)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/** The size is the width; a few icons are taller or shorter than that. */
const sizeTitle = (format: string, size: string) => `${formatName(format)} ${size} px`;

/**
 * Every other format and size. They come with the icon's details, which are
 * only fetched once the menu opens.
 */
function DownloadMenu({ icon, onDownload }: { icon: IconRef; onDownload: (format: string, url: string) => void }) {
  const [opened, setOpened] = useState(false);
  const { data, isLoading, error, revalidate } = usePromise(getIconDetails, [icon], {
    execute: opened,
    failureToastOptions: { title: "Could not load the formats" },
  });
  return (
    <ActionPanel.Submenu
      title="Download Other Format…"
      icon={Icon.Download}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "d" },
        Windows: { modifiers: ["ctrl", "shift"], key: "d" },
      }}
      isLoading={isLoading}
      onOpen={() => (error ? void revalidate() : setOpened(true))}
    >
      {Object.entries(data?.download ?? {}).map(([format, files]) =>
        typeof files === "string" ? null : (
          <ActionPanel.Section key={format} title={formatName(format)}>
            {Object.entries(files).map(([size, url]) => (
              <Action
                key={size}
                title={sizeTitle(format, size)}
                icon={Icon.Image}
                onAction={() => onDownload(format, url)}
              />
            ))}
          </ActionPanel.Section>
        ),
      )}
    </ActionPanel.Submenu>
  );
}
