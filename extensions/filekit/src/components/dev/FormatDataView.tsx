import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { applyEdits, openAtLine, saveNextTo } from "../../lib/actions/dev-flows";
import { readLimited } from "../../lib/convert/document";
import {
  dataFormatOf,
  type DataFormat,
  formatJson,
  formatXml,
  formatYaml,
  minifyJson,
  sortJsonKeys,
  type Validation,
  validateJson,
  validateXml,
  validateYaml,
} from "../../lib/dev/structured";
import { showFailure } from "../../lib/feedback";
import { extensionOf, splitName } from "../../lib/filesystem/names";
import type { Preferences } from "../../lib/prefs";

interface Option {
  id: string;
  title: string;
  run: (text: string) => string;
}

const OPTIONS: Record<DataFormat, Option[]> = {
  json: [
    { id: "format", title: "Format (2 spaces)", run: (t) => formatJson(t, 2) },
    { id: "format4", title: "Format (4 spaces)", run: (t) => formatJson(t, 4) },
    { id: "tabs", title: "Format (tabs)", run: (t) => formatJson(t, "tab") },
    { id: "minify", title: "Minify", run: (t) => `${minifyJson(t)}\n` },
    { id: "sort", title: "Sort Keys", run: (t) => sortJsonKeys(t) },
  ],
  yaml: [{ id: "format", title: "Format", run: formatYaml }],
  xml: [{ id: "format", title: "Format", run: (t) => formatXml(t) }],
};

function validate(format: DataFormat, text: string): Validation {
  return format === "json" ? validateJson(text) : format === "yaml" ? validateYaml(text) : validateXml(text);
}

async function load(path: string) {
  const text = await readLimited(path);
  const ext = extensionOf(basename(path));
  const format: DataFormat = dataFormatOf(ext) ?? (validateJson(text).ok ? "json" : "yaml");
  return { text, format, validation: validate(format, text) };
}

function fence(text: string, lang: string): string {
  const lines = text.split("\n");
  const shown = lines.slice(0, 300).join("\n");
  return `\`\`\`${lang}\n${shown}${lines.length > 300 ? "\n…" : ""}\n\`\`\``;
}

/** Validate, format, minify or sort a JSON, YAML or XML file, with a preview before anything is written. */
export function FormatDataView({ path, prefs }: { path: string; prefs: Preferences }) {
  const { data, isLoading, error } = usePromise(load, [path], { onError: () => undefined });
  const name = basename(path);
  if (error) {
    return (
      <List>
        <List.EmptyView icon={Icon.Warning} title={`Couldn't read ${name}`} description={error.message} />
      </List>
    );
  }
  const v = data?.validation;
  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      navigationTitle={name}
      searchBarPlaceholder={data ? `${data.format.toUpperCase()} · ${v?.ok ? "valid" : "has errors"}` : "Reading…"}
    >
      {data && v && (
        <List.Section title="Validation">
          {v.ok ? (
            <List.Item
              title={`Valid ${data.format.toUpperCase()}`}
              icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
              detail={<List.Item.Detail markdown={fence(data.text, data.format)} />}
            />
          ) : (
            v.issues.map((issue, i) => (
              <List.Item
                key={i}
                title={issue.message}
                subtitle={issue.line ? `line ${issue.line}, column ${issue.column}` : undefined}
                icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                detail={
                  <List.Item.Detail
                    markdown={
                      issue.line
                        ? fence(
                            data.text
                              .split("\n")
                              .slice(Math.max(0, issue.line - 6), issue.line + 5)
                              .join("\n"),
                            data.format,
                          )
                        : issue.message
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <Action
                      title="Open in Editor at Line"
                      icon={Icon.Code}
                      onAction={() => openAtLine(path, issue.line ?? 1, issue.column ?? 1, prefs).catch(showFailure)}
                    />
                  </ActionPanel>
                }
              />
            ))
          )}
        </List.Section>
      )}
      {data && v?.ok && (
        <List.Section title="Transform">
          {OPTIONS[data.format].map((o) => {
            let result: string;
            try {
              result = o.run(data.text);
            } catch (e) {
              result = `Error: ${(e as Error).message}`;
            }
            const unchanged = result === data.text;
            const { base, ext } = splitName(name);
            return (
              <List.Item
                key={o.id}
                title={o.title}
                icon={Icon.Wand}
                accessories={unchanged ? [{ tag: "Already like this" }] : []}
                detail={<List.Item.Detail markdown={fence(result, data.format)} />}
                actions={
                  <ActionPanel>
                    <Action
                      title="Replace File"
                      icon={Icon.CheckCircle}
                      onAction={() =>
                        applyEdits([{ path, contents: result }], `${o.title} ${name}`, prefs).catch(showFailure)
                      }
                    />
                    <Action
                      title="Save as New File"
                      icon={Icon.NewDocument}
                      shortcut={Keyboard.Shortcut.Common.New}
                      onAction={() =>
                        saveNextTo(
                          path,
                          `${base} (${o.id === "minify" ? "min" : "formatted"})${ext}`,
                          result,
                          prefs,
                        ).catch(showFailure)
                      }
                    />
                    <Action.CopyToClipboard
                      title="Copy Result"
                      content={result}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
