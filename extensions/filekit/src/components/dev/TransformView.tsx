import { Action, ActionPanel, Clipboard, Color, Form, Icon, List, showHUD, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useState } from "react";
import { applyEdits, saveManyNextTo, saveNextTo } from "../../lib/actions/dev-flows";
import { looksBinary } from "../../lib/actions/paths";
import { formatBytes } from "../../lib/archive/entries";
import {
  base64Decode,
  base64Encode,
  decode,
  detectEncoding,
  readTextBuffer,
  splitByLines,
  type TextStats,
  textStats,
  type Transform,
  TRANSFORM_LABELS,
  transformText,
} from "../../lib/dev/text";
import { showFailure } from "../../lib/feedback";
import { extensionOf, splitName } from "../../lib/filesystem/names";
import type { Preferences } from "../../lib/prefs";

interface Loaded {
  path: string;
  buf: Buffer;
  stats: TextStats;
  binary: boolean;
}

async function load(paths: string[]): Promise<Loaded[]> {
  const out: Loaded[] = [];
  for (const path of paths) {
    const buf = await readTextBuffer(path);
    const binary = looksBinary(buf.subarray(0, 8192)) && detectEncoding(buf).startsWith("utf-16") === false;
    out.push({ path, buf, stats: textStats(binary ? Buffer.alloc(0) : buf), binary });
  }
  return out;
}

const ENDING_LABEL = { lf: "LF (Unix)", crlf: "CRLF (Windows)", cr: "CR (classic Mac)", mixed: "Mixed", none: "None" };

function SplitForm({ file, prefs }: { file: Loaded; prefs: Preferences }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      navigationTitle={`Split ${basename(file.path)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Split"
            icon={Icon.List}
            onSubmit={async (v: { lines: string }) => {
              const n = Number.parseInt(v.lines, 10);
              if (!Number.isFinite(n) || n < 1) {
                setError("A number of lines");
                return;
              }
              const text = decode(file.buf, file.stats.encoding);
              const parts = splitByLines(text, n);
              const { base, ext } = splitName(basename(file.path));
              await saveManyNextTo(
                file.path,
                parts.map((contents, i) => ({ name: `${base} part ${i + 1}${ext}`, contents })),
                prefs,
                `Split ${basename(file.path)}`,
              ).catch(showFailure);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`${file.stats.lines.toLocaleString()} lines. Parts are saved next to the file; the original stays as it is.`}
      />
      <Form.TextField
        placeholder="1000"
        id="lines"
        title="Lines per Part"
        defaultValue="1000"
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

/** Line endings, BOM, whitespace, encoding, Base64, counts, split and merge for text files. */
export function TransformView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading, error, revalidate } = usePromise(load, [paths], { onError: () => undefined });
  const files = data ?? [];
  const texts = files.filter((f) => !f.binary);
  const single = files.length === 1 ? files[0] : undefined;
  const label = files.length === 1 ? basename(files[0].path) : `${files.length} files`;

  const statsMd = (f: Loaded) =>
    f.binary
      ? `**${basename(f.path)}** is binary (${formatBytes(f.buf.length)}). Base64 encoding is available.`
      : [
          `**${basename(f.path)}**`,
          "",
          `| | |`,
          `| --- | --- |`,
          `| Lines | ${f.stats.lines.toLocaleString()} |`,
          `| Words | ${f.stats.words.toLocaleString()} |`,
          `| Characters | ${f.stats.characters.toLocaleString()} |`,
          `| Size | ${formatBytes(f.stats.bytes)} |`,
          `| Encoding | ${f.stats.encoding} |`,
          `| Line endings | ${ENDING_LABEL[f.stats.lineEnding]} |`,
          `| Lines with trailing spaces | ${f.stats.trailingWhitespaceLines} |`,
        ].join("\n");

  const detail = <List.Item.Detail markdown={files.map(statsMd).join("\n\n---\n\n")} />;

  const transforms: Transform[] = [
    "to-lf",
    "to-crlf",
    "trim-trailing",
    "strip-bom",
    "to-utf8",
    "ensure-final-newline",
    "tabs-to-spaces",
  ];
  const applies = (t: Transform, f: Loaded) => {
    if (f.binary) return false;
    switch (t) {
      case "to-lf":
        return f.stats.lineEnding === "crlf" || f.stats.lineEnding === "cr" || f.stats.lineEnding === "mixed";
      case "to-crlf":
        return f.stats.lineEnding !== "crlf" && f.stats.lineEnding !== "none";
      case "trim-trailing":
        return f.stats.trailingWhitespaceLines > 0;
      case "strip-bom":
        return f.stats.encoding === "utf-8-bom";
      case "to-utf8":
        return f.stats.encoding !== "utf-8" && f.stats.encoding !== "ascii";
      default:
        return true;
    }
  };

  async function run(t: Transform) {
    const targets = texts.filter((f) => applies(t, f));
    const edits = targets
      .map((f) => ({ path: f.path, contents: transformText(f.buf, t) }))
      .filter((e, i) => !e.contents.equals(targets[i].buf));
    if (edits.length === 0) {
      await showHUD("Nothing to change");
      return;
    }
    await applyEdits(edits, TRANSFORM_LABELS[t], prefs).catch(showFailure);
    revalidate();
  }

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder={`Transform ${label}…`}>
      {error && <List.EmptyView icon={Icon.Warning} title="Couldn't read the files" description={error.message} />}
      {texts.length > 0 && (
        <List.Section title="Clean Up" subtitle="In place · Undo restores the original">
          {transforms.map((t) => {
            const n = texts.filter((f) => applies(t, f)).length;
            return (
              <List.Item
                key={t}
                title={TRANSFORM_LABELS[t]}
                icon={n ? Icon.Wand : { source: Icon.CheckCircle, tintColor: Color.SecondaryText }}
                accessories={[
                  n
                    ? { tag: { value: `${n} file${n === 1 ? "" : "s"}`, color: Color.Blue } }
                    : { text: "nothing to do" },
                ]}
                detail={detail}
                actions={
                  <ActionPanel>
                    <Action title={`${TRANSFORM_LABELS[t]}`} icon={Icon.Wand} onAction={() => run(t)} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
      {single && (
        <List.Section title="Base64">
          <List.Item
            title="Copy as Base64"
            icon={Icon.Clipboard}
            detail={detail}
            actions={
              <ActionPanel>
                <Action
                  title="Copy as Base64"
                  onAction={async () => {
                    await Clipboard.copy(base64Encode(single.buf));
                    await showHUD(`Copied ${basename(single.path)} as Base64`);
                  }}
                />
                <Action
                  title="Copy as Data URL"
                  onAction={async () => {
                    const ext = extensionOf(basename(single.path));
                    const mime =
                      {
                        png: "image/png",
                        jpg: "image/jpeg",
                        jpeg: "image/jpeg",
                        gif: "image/gif",
                        svg: "image/svg+xml",
                        webp: "image/webp",
                        pdf: "application/pdf",
                        json: "application/json",
                        txt: "text/plain",
                      }[ext] ?? "application/octet-stream";
                    await Clipboard.copy(`data:${mime};base64,${base64Encode(single.buf)}`);
                    await showHUD("Copied a data URL");
                  }}
                />
              </ActionPanel>
            }
          />
          <List.Item
            title="Save as Base64 File (.b64)"
            icon={Icon.SaveDocument}
            detail={detail}
            actions={
              <ActionPanel>
                <Action
                  title="Save as Base64 File"
                  onAction={() =>
                    saveNextTo(
                      single.path,
                      `${basename(single.path)}.b64`,
                      `${base64Encode(single.buf, 76)}\n`,
                      prefs,
                    ).catch(showFailure)
                  }
                />
              </ActionPanel>
            }
          />
          {!single.binary && (
            <List.Item
              title="Decode Base64 File"
              icon={Icon.Download}
              detail={detail}
              actions={
                <ActionPanel>
                  <Action
                    title="Decode to New File"
                    onAction={async () => {
                      try {
                        const out = base64Decode(single.buf.toString("utf8"));
                        const name = basename(single.path).replace(/\.(b64|base64)$/i, "") || "decoded";
                        await saveNextTo(
                          single.path,
                          name === basename(single.path) ? `${name}.decoded` : name,
                          out,
                          prefs,
                        );
                      } catch (e) {
                        await showFailure(e);
                      }
                    }}
                  />
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}
      {texts.length > 0 && (
        <List.Section title="Split and Merge">
          {single && !single.binary && (
            <List.Item
              title="Split by Lines…"
              icon={Icon.List}
              detail={detail}
              actions={
                <ActionPanel>
                  <Action.Push title="Split by Lines…" target={<SplitForm file={single} prefs={prefs} />} />
                </ActionPanel>
              }
            />
          )}
          {texts.length > 1 && (
            <List.Item
              title={`Merge ${texts.length} Files`}
              icon={Icon.Layers}
              subtitle="In the order selected"
              detail={detail}
              actions={
                <ActionPanel>
                  <Action
                    title="Merge into New File"
                    onAction={() => {
                      const ext = splitName(basename(texts[0].path)).ext;
                      const merged = texts.map((f) => decode(f.buf, f.stats.encoding).replace(/\n?$/, "\n")).join("");
                      return saveNextTo(
                        texts[0].path,
                        `Merged${ext}`,
                        merged,
                        prefs,
                        `Merged ${texts.length} files`,
                      ).catch(showFailure);
                    }}
                  />
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}
    </List>
  );
}
