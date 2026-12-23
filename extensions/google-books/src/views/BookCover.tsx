import { useEffect } from "react";
import { Action, ActionPanel, Clipboard, Detail, Icon, Keyboard, showInFinder, showToast, Toast } from "@raycast/api";
import { VolumeItem } from "../types/google-books.dt";
import { getBookLink, getLargeCover } from "../utils/books";
import { fetchCoverBuffer, saveCoverToDownloads } from "../utils/covers";
import { bookLogger, summarizeBook } from "../utils/log";
import { showError } from "../utils/toast";
import { writeFile } from "fs/promises";
import { tmpdir } from "os";
import { basename, join } from "path";

export function BookCover({ item }: { item: VolumeItem }) {
  const cover = getLargeCover(item);
  const link = getBookLink(item);

  useEffect(() => {
    bookLogger.debug("Opened cover", summarizeBook(item));
  }, [item]);

  const markdown = cover ? `# ![Cover](${cover})` : `# No cover available.`;
  const safeName = (item.volumeInfo?.title ?? "cover").replace(/[^a-zA-Z0-9]/g, "_").substring(0, 60);

  return (
    <Detail
      navigationTitle="Cover"
      markdown={markdown}
      actions={
        <ActionPanel>
          {cover && (
            <ActionPanel.Section>
              <Action
                icon={Icon.Download}
                title="Download Cover"
                onAction={async () => {
                  try {
                    const buffer = await fetchCoverBuffer(cover);
                    const filePath = await saveCoverToDownloads(`${safeName}_cover`, buffer);
                    bookLogger.debug("Downloaded cover", { id: item.id, bytes: buffer.length, filePath });
                    await showToast({
                      style: Toast.Style.Success,
                      title: "Cover Downloaded",
                      message: `${basename(filePath)} in Downloads`,
                      primaryAction: {
                        title: "Show in Finder",
                        shortcut: { modifiers: ["cmd"], key: "o" },
                        onAction: () => showInFinder(filePath),
                      },
                      secondaryAction: {
                        title: "Copy Path",
                        shortcut: Keyboard.Shortcut.Common.CopyPath,
                        onAction: async (toast) => {
                          await Clipboard.copy(filePath);
                          toast.message = "Path copied to clipboard";
                        },
                      },
                    });
                  } catch (error) {
                    bookLogger.error("Cover download failed", { id: item.id, error });
                    await showError(error, "Download Failed", "Could not download the cover image.");
                  }
                }}
              />
              <Action
                icon={Icon.Clipboard}
                title="Copy Cover"
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={async () => {
                  try {
                    const buffer = await fetchCoverBuffer(cover);
                    const tempPath = join(tmpdir(), `raycast-google-books-${item.id}.jpg`);
                    await writeFile(tempPath, buffer);
                    await Clipboard.copy({ file: tempPath });
                    bookLogger.debug("Copied cover", { id: item.id, bytes: buffer.length });
                    await showToast({
                      style: Toast.Style.Success,
                      title: "Cover Copied to Clipboard",
                    });
                  } catch (error) {
                    bookLogger.error("Cover copy failed", { id: item.id, error });
                    await showError(error, "Copy Failed", "Could not copy the cover image.");
                  }
                }}
              />
              <Action.CopyToClipboard
                icon={Icon.Link}
                title="Copy Cover URL"
                content={cover}
                shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
              />
            </ActionPanel.Section>
          )}
          {link && (
            <ActionPanel.Section>
              <Action.OpenInBrowser url={link} />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
