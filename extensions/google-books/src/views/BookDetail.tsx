import { useEffect } from "react";
import { Action, ActionPanel, Detail, Keyboard } from "@raycast/api";
import { VolumeItem } from "../types/google-books.dt";
import { convertInfoToMarkdown, getBookLink } from "../utils/books";
import { bookLogger, summarizeBook } from "../utils/log";

export function BookDetail({ item }: { item: VolumeItem }) {
  const link = getBookLink(item);

  useEffect(() => {
    bookLogger.debug("Opened description", summarizeBook(item));
  }, [item]);

  return (
    <Detail
      navigationTitle={item.volumeInfo?.title ?? "Book Details"}
      markdown={convertInfoToMarkdown(item)}
      actions={
        <ActionPanel>
          {link && <Action.OpenInBrowser url={link} />}
          {link && (
            <Action.CopyToClipboard
              shortcut={Keyboard.Shortcut.Common.Copy}
              title="Copy URL to Clipboard"
              content={link}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
