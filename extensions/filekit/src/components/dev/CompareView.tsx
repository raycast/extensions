import { Action, ActionPanel, Clipboard, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { saveNextTo } from "../../lib/actions/dev-flows";
import { looksBinary } from "../../lib/actions/paths";
import { unifiedDiff } from "../../lib/dev/diff";
import { readTextBuffer } from "../../lib/dev/text";
import { FileKitError } from "../../lib/errors";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";
import { runFile } from "../../lib/shell/run";
import { which } from "../../lib/shell/which";

async function readText(path: string): Promise<string> {
  const buf = await readTextBuffer(path);
  if (looksBinary(buf.subarray(0, 8192)))
    throw new FileKitError("not-supported", `${basename(path)} isn't a text file`);
  return buf.toString("utf8");
}

async function compare(paths: string[]) {
  const a = await readText(paths[0]);
  const bName = paths[1] ? basename(paths[1]) : "Clipboard";
  const b = paths[1] ? await readText(paths[1]) : ((await Clipboard.readText()) ?? "");
  const result = unifiedDiff(a, b, basename(paths[0]), bName);
  const opendiff = await which("opendiff", ["/usr/bin"]);
  return { ...result, aName: basename(paths[0]), bName, opendiff };
}

/** Compares two files, or one file with the clipboard, as a unified diff. */
export function CompareView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading, error } = usePromise(compare, [paths], { onError: () => undefined });
  if (error) {
    return (
      <List>
        <List.EmptyView icon={Icon.Warning} title="Couldn't compare" description={error.message} />
      </List>
    );
  }
  const s = data?.summary;
  const markdown = !data
    ? ""
    : s?.identical
      ? `**${data.aName}** and **${data.bName}** have the same text (line endings ignored).`
      : `\`\`\`diff\n${data.text.split("\n").slice(0, 2000).join("\n")}\n\`\`\``;
  return (
    <List isLoading={isLoading} isShowingDetail navigationTitle={data ? `${data.aName} ↔ ${data.bName}` : "Compare"}>
      {data && (
        <List.Item
          title={s?.identical ? "Identical" : `+${s?.added} −${s?.removed}`}
          subtitle={`${data.aName} → ${data.bName}`}
          icon={
            s?.identical
              ? { source: Icon.CheckCircle, tintColor: Color.Green }
              : { source: Icon.ArrowRight, tintColor: Color.Orange }
          }
          detail={<List.Item.Detail markdown={markdown} />}
          actions={
            <ActionPanel>
              {!s?.identical && <Action.CopyToClipboard title="Copy Diff" content={data.text} />}
              {!s?.identical && (
                <Action
                  title="Save as Patch"
                  icon={Icon.SaveDocument}
                  shortcut={Keyboard.Shortcut.Common.New}
                  onAction={() => saveNextTo(paths[0], `${data.aName}.patch`, data.text, prefs).catch(showFailure)}
                />
              )}
              {data.opendiff && paths[1] && (
                <Action
                  title="Open in FileMerge"
                  icon={Icon.AppWindowSidebarLeft}
                  onAction={() => runFile(data.opendiff as string, [paths[0], paths[1]]).catch(showFailure)}
                />
              )}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
