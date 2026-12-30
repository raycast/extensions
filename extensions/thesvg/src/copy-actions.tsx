import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { access, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import {
  fetchSvg,
  getSaveFolder,
  toCssBackground,
  toDataUri,
  toHtmlImgUrl,
  toJsx,
} from "./api";

type Props = {
  svgUrl: string;
  slug: string;
  title: string;
  /** File name without extension for saved files, defaults to the slug. */
  fileName?: string;
  /** jsDelivr URL for the same file, offered as a copy action when set. */
  cdnUrl?: string;
};

// Never replaces an earlier export: a taken name gets " (2)", " (3)" and so on.
async function uniquePath(dir: string, name: string): Promise<string> {
  for (let n = 1; ; n++) {
    const file = join(dir, n === 1 ? `${name}.svg` : `${name} (${n}).svg`);
    try {
      await access(file);
    } catch {
      return file;
    }
  }
}

type SaveTarget = "downloads" | "desktop" | "custom";

function folderFor(target: SaveTarget): string {
  if (target === "desktop") return join(homedir(), "Desktop");
  if (target === "custom")
    return getSaveFolder() ?? join(homedir(), "Downloads");
  return join(homedir(), "Downloads");
}

// Writes the SVG to disk and offers to reveal it, so exporting never needs a manual paste.
function SaveAction({
  title,
  icon,
  svgUrl,
  fileName,
  target,
}: {
  title: string;
  icon: Icon;
  svgUrl: string;
  fileName: string;
  target: SaveTarget;
}) {
  return (
    <Action
      title={title}
      icon={icon}
      onAction={async () => {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Saving SVG…",
        });
        try {
          const svg = await fetchSvg(svgUrl);
          if (!svg) throw new Error("SVG not available");
          const dir = folderFor(target);
          await mkdir(dir, { recursive: true });
          const path = await uniquePath(dir, fileName);
          await writeFile(path, svg, "utf8");
          toast.style = Toast.Style.Success;
          toast.title = `Saved ${basename(path)}`;
          toast.message = dir;
          toast.primaryAction = {
            title: "Show in Finder",
            onAction: () => showInFinder(path),
          };
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = "Failed to save";
          toast.message =
            error instanceof Error ? error.message : "Unknown error";
        }
      }}
    />
  );
}

// Fetches the SVG on demand so grids never load every file up front.
function FetchCopyAction({
  title,
  icon,
  shortcut,
  svgUrl,
  label,
  transform,
}: {
  title: string;
  icon: Icon;
  shortcut?: Keyboard.Shortcut;
  svgUrl: string;
  label: string;
  transform: (svg: string) => string;
}) {
  return (
    <Action
      title={title}
      icon={icon}
      shortcut={shortcut}
      onAction={async () => {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Fetching SVG…",
        });
        try {
          const svg = await fetchSvg(svgUrl);
          if (!svg) throw new Error("SVG not available");
          await Clipboard.copy(transform(svg));
          toast.style = Toast.Style.Success;
          toast.title = `Copied ${label}`;
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = "Failed to copy";
          toast.message =
            error instanceof Error ? error.message : "Unknown error";
        }
      }}
    />
  );
}

export function IconCopyActions({
  svgUrl,
  slug,
  title,
  fileName,
  cdnUrl,
}: Props) {
  const name = fileName ?? slug;
  return (
    <>
      <ActionPanel.Section>
        <FetchCopyAction
          title="Copy SVG"
          icon={Icon.Clipboard}
          svgUrl={svgUrl}
          label={`${title} SVG`}
          transform={(svg) => svg}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy As">
        <FetchCopyAction
          title="Copy as JSX Component"
          icon={Icon.Code}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "j" },
            Windows: { modifiers: ["ctrl", "shift"], key: "j" },
          }}
          svgUrl={svgUrl}
          label={`${title} JSX`}
          transform={(svg) => toJsx(svg, slug)}
        />
        <Action.CopyToClipboard
          title="Copy as HTML Img Tag"
          icon={Icon.Globe}
          content={toHtmlImgUrl(svgUrl, title)}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "h" },
            Windows: { modifiers: ["ctrl", "shift"], key: "h" },
          }}
        />
        <FetchCopyAction
          title="Copy as Data URI"
          icon={Icon.Link}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "d" },
            Windows: { modifiers: ["ctrl", "shift"], key: "d" },
          }}
          svgUrl={svgUrl}
          label={`${title} data URI`}
          transform={toDataUri}
        />
        <FetchCopyAction
          title="Copy as CSS Background"
          icon={Icon.Brush}
          svgUrl={svgUrl}
          label={`${title} CSS background`}
          transform={toCssBackground}
        />
        <Action.CopyToClipboard
          title="Copy as Markdown Image"
          icon={Icon.Text}
          content={`![${title}](${svgUrl})`}
        />
        {cdnUrl && (
          <Action.CopyToClipboard
            title="Copy JsDelivr CDN URL"
            icon={Icon.Globe}
            content={cdnUrl}
          />
        )}
        <Action.CopyToClipboard
          title="Copy Direct URL"
          content={svgUrl}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Save And Export">
        <SaveAction
          title="Save SVG to Downloads"
          icon={Icon.Download}
          svgUrl={svgUrl}
          fileName={name}
          target="downloads"
        />
        <SaveAction
          title="Save SVG to Desktop"
          icon={Icon.Desktop}
          svgUrl={svgUrl}
          fileName={name}
          target="desktop"
        />
        <SaveAction
          title="Save SVG to Chosen Folder"
          icon={Icon.Folder}
          svgUrl={svgUrl}
          fileName={name}
          target="custom"
        />
        <Action
          title="Paste SVG into Frontmost App"
          icon={Icon.Window}
          onAction={async () => {
            const svg = await fetchSvg(svgUrl);
            if (!svg) {
              await showToast({
                style: Toast.Style.Failure,
                title: "SVG not available",
              });
              return;
            }
            await Clipboard.paste(svg);
          }}
        />
      </ActionPanel.Section>
    </>
  );
}
