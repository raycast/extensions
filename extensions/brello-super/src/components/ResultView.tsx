import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { basename, extname } from "node:path";
import { CallResult, resultCopyText, resultFiles, resultFolder, resultText } from "../lib/mcp";

const PICTURES = new Set([".png", ".jpg", ".jpeg", ".gif", ".heic", ".tiff", ".webp", ".avif", ".bmp"]);

/** What a tool made: its own words, the pictures it made, and actions to open them. */
export function ResultView({ title, result }: { title: string; result: CallResult }) {
  const files = resultFiles(result);
  const folder = resultFolder(result);
  const text = resultText(result);
  const copyable = resultCopyText(result);
  const pictures = files
    .filter((file) => PICTURES.has(extname(file).toLowerCase()))
    .slice(0, 4)
    .map((file) => `![${basename(file)}](${encodeURI(`file://${file}`)})`);

  const markdown = [`# ${title}`, "```\n" + (text || "Done.") + "\n```", ...pictures].join("\n\n");

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          {files.length > 0 && <Action.Open title="Open Result" target={files[0]} />}
          {files.length > 0 && <Action.ShowInFinder path={files[0]} />}
          {folder && <Action.Open title="Open Results Folder" target={folder} icon={Icon.Folder} />}
          {copyable && <Action.CopyToClipboard title="Copy Result" content={copyable} />}
          {text && (
            <Action.CopyToClipboard title="Copy Summary" content={text} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
        </ActionPanel>
      }
    />
  );
}
