import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useMemo } from "react";
import { templateIcon } from "../icons";
import { useUserTemplates } from "../../hooks/useUserTemplates";
import { type Detection, detectClipboard, KIND_LABELS, suggestBaseName } from "../../lib/clipboard/detect";
import { readClipboard } from "../../lib/clipboard/read";
import { saveClipboard } from "../../lib/clipboard/save";
import { describeError } from "../../lib/errors";
import { showFailure } from "../../lib/feedback";
import { describeTarget } from "../../lib/finder/context";
import { getTargetFolder } from "../../lib/finder/target";
import { getPrefs } from "../../lib/prefs";
import { allTemplates, templateHint } from "../../lib/templates/registry";
import type { FileTemplate } from "../../lib/templates/types";

const PREVIEW_CHARS = 4000;

function fenced(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  const body = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}\n…` : text;
  return `${fence}\n${body}\n${fence}`;
}

function previewMarkdown(detection: Detection, text: string | undefined): string {
  switch (detection.kind) {
    case "file":
      return `**Copied file**\n\n\`${detection.path}\``;
    case "image":
      return "**Image on the clipboard**\n\nSaved as PNG.";
    case "url":
      return `**Web link**\n\n${detection.url}`;
    case "empty":
      return "The clipboard is empty.";
    default:
      return fenced(text ?? detection.content);
  }
}

async function load(defaultFolder: string) {
  const [target, snapshot] = await Promise.all([getTargetFolder(defaultFolder), readClipboard()]);
  return { target, snapshot, detection: detectClipboard(snapshot) };
}

export function ClipboardAsView() {
  const prefs = useMemo(getPrefs, []);
  const user = useUserTemplates();
  const templates = useMemo(
    () => allTemplates(prefs.customExtensions, user.templates).filter((t) => t.id !== "empty"),
    [prefs.customExtensions, user.templates],
  );
  const { data, isLoading, error, revalidate } = usePromise(load, [prefs.defaultFolder], { onError: () => undefined });

  if (error) {
    const { title, message } = describeError(error);
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={title}
          description={message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const detection = data?.detection;
  const text = data?.snapshot.text?.trim() ? data.snapshot.text : data?.snapshot.html;
  const where = data ? describeTarget(data.target) : "…";

  async function save(template?: FileTemplate) {
    if (!data) {
      return;
    }
    try {
      await saveClipboard(data.snapshot, data.detection, data.target.path, prefs, { template });
    } catch (e) {
      await showFailure(e);
    }
  }

  const detectedName =
    detection && detection.kind !== "empty"
      ? detection.kind === "file"
        ? basename(detection.path)
        : `${suggestBaseName(detection)}.${detection.extension}`
      : "";

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder={`Save clipboard as… — into ${where}`}>
      {detection && detection.kind !== "empty" && (
        <List.Section title="Detected" subtitle={where}>
          <List.Item
            title={KIND_LABELS[detection.kind]}
            subtitle={detectedName}
            icon={{ source: Icon.Wand, tintColor: Color.Purple }}
            detail={<List.Item.Detail markdown={previewMarkdown(detection, text)} />}
            actions={
              <ActionPanel>
                <Action title={`Save as ${KIND_LABELS[detection.kind]}`} icon={Icon.Download} onAction={() => save()} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {detection?.kind === "empty" && <List.EmptyView icon={Icon.Clipboard} title="The clipboard is empty" />}
      {text && (
        <List.Section title="Save Text As">
          {templates.map((template) => (
            <List.Item
              key={template.id}
              title={template.label}
              subtitle={templateHint(template)}
              icon={templateIcon(template)}
              keywords={[template.extension ?? "", template.fixedName ?? "", ...(template.keywords ?? [])].filter(
                Boolean,
              )}
              detail={<List.Item.Detail markdown={fenced(text)} />}
              actions={
                <ActionPanel>
                  <Action title={`Save as ${template.label}`} icon={Icon.Download} onAction={() => save(template)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
