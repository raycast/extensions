import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  Detail,
  Grid,
  Icon,
  Keyboard,
  showHUD,
  showToast,
  Toast,
  trash,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readdir, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { DOWNLOAD_URL, fuwaSaveFolder, isFuwaInstalled } from "./fuwa";

const IMAGE_TYPES = new Set([".png", ".jpg", ".jpeg", ".heic"]);
const LIMIT = 60;

type Capture = { path: string; name: string; modified: Date };

/** The newest images in Fuwa's save folder. */
async function loadCaptures(): Promise<{ installed: boolean; folder: string; captures: Capture[] }> {
  const installed = await isFuwaInstalled();
  const folder = await fuwaSaveFolder();
  if (!installed) return { installed, folder, captures: [] };

  let names: string[] = [];
  try {
    names = await readdir(folder);
  } catch {
    return { installed, folder, captures: [] };
  }
  const images = names.filter((name) => !name.startsWith(".") && IMAGE_TYPES.has(extname(name).toLowerCase()));
  const captures = await Promise.all(
    images.map(async (name) => {
      const path = join(folder, name);
      try {
        return { path, name, modified: (await stat(path)).mtime };
      } catch {
        return undefined;
      }
    }),
  );
  return {
    installed,
    folder,
    captures: captures
      .filter((c): c is Capture => c !== undefined)
      .sort((a, b) => b.modified.getTime() - a.modified.getTime())
      .slice(0, LIMIT),
  };
}

export default function Command() {
  const { data, isLoading, revalidate } = usePromise(loadCaptures);

  if (data && !data.installed) {
    return (
      <Detail
        markdown={`# Fuwa isn't installed\n\nThis extension works with **Fuwa**, a tiny menu bar app that puts screenshots, and their preview, on the screen you're actually using.\n\nDownload it, open it once, then come back here.`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Download Fuwa" url={DOWNLOAD_URL} />
          </ActionPanel>
        }
      />
    );
  }

  async function remove(capture: Capture) {
    const confirmed = await confirmAlert({
      title: "Move to Trash?",
      message: `"${capture.name}" goes to the Trash, so you can still put it back.`,
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await trash(capture.path);
      await showToast({ style: Toast.Style.Success, title: "Moved to Trash" });
      revalidate();
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't move it to the Trash", message: String(error) });
    }
  }

  return (
    <Grid
      columns={4}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      searchBarPlaceholder="Search by name"
    >
      {data && data.captures.length === 0 ? (
        <Grid.EmptyView
          icon={Icon.Camera}
          title="No captures yet"
          description={`Nothing in ${basename(data.folder)} so far. Take one with Fuwa and it shows up here.`}
        />
      ) : (
        data?.captures.map((capture) => (
          <Grid.Item
            key={capture.path}
            content={{ source: capture.path }}
            title={capture.name.replace(/\.[^.]+$/, "")}
            subtitle={capture.modified.toLocaleString()}
            keywords={[capture.name]}
            actions={
              <ActionPanel>
                <Action
                  title="Copy Image"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy({ file: capture.path });
                    await showHUD("Copied");
                  }}
                />
                <Action.Open title="Open" target={capture.path} />
                <Action.ShowInFinder path={capture.path} />
                <Action.CopyToClipboard
                  title="Copy Path"
                  content={capture.path}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action
                  title="Delete"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(capture)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </Grid>
  );
}
