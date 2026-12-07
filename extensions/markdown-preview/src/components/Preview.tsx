import { Action, ActionPanel, Detail, Icon, Keyboard, showToast, Toast, useNavigation } from "@raycast/api";
import { ReactElement, useEffect, useMemo } from "react";
import { AI_TASKS, TRANSLATION_LANGUAGES } from "../lib/ai";
import {
  canUseAI,
  errorMessage,
  openInBrowser,
  primaryCopyAction,
  rememberPreview,
  renderOptions,
  revealHtmlFile,
} from "../lib/raycast";
import { markdownToHtml } from "../lib/render";
import { formatReadingTime, markdownStats } from "../lib/stats";
import { AIResult } from "./AIResult";
import { Editor } from "./Editor";

type Props = {
  markdown: string;
  /** Set when the preview was opened from the editor, which "Back to Editor" returns to. */
  fromEditor?: boolean;
  /** Recent Previews opens documents that are already in the history. */
  remember?: boolean;
  /** History entry to update instead of adding a new one (one per editing session). */
  historyId?: string;
};

async function run(title: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title, message: errorMessage(error) });
  }
}

export function Preview({ markdown, fromEditor = false, remember = true, historyId }: Props) {
  const { pop, push } = useNavigation();
  const html = useMemo(() => markdownToHtml(markdown, renderOptions()), [markdown]);
  const stats = useMemo(() => markdownStats(markdown), [markdown]);
  const aiAvailable = canUseAI();

  useEffect(() => {
    if (remember) rememberPreview(markdown, historyId).catch(() => undefined);
  }, [markdown, remember, historyId]);

  const copyActions: Record<string, ReactElement> = {
    "rich-text": (
      <Action.CopyToClipboard
        key="rich-text"
        title="Copy as Rich Text"
        icon={Icon.Text}
        content={{ html, text: markdown }}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
      />
    ),
    markdown: (
      <Action.CopyToClipboard
        key="markdown"
        title="Copy Markdown"
        content={markdown}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
    ),
    html: (
      <Action.CopyToClipboard
        key="html"
        title="Copy HTML"
        icon={Icon.Code}
        content={html}
        shortcut={Keyboard.Shortcut.Common.CopyName}
      />
    ),
  };
  const primary = primaryCopyAction();
  const orderedCopyActions = [primary, ...Object.keys(copyActions).filter((key) => key !== primary)].map(
    (key) => copyActions[key],
  );

  return (
    <Detail
      navigationTitle="Markdown Preview"
      markdown={markdown}
      actions={
        <ActionPanel>
          <ActionPanel.Section>{orderedCopyActions}</ActionPanel.Section>
          <ActionPanel.Section>
            {fromEditor ? (
              <Action
                title="Back to Editor"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={pop}
              />
            ) : (
              <Action.Push
                title="Edit in Editor"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<Editor initialText={markdown} />}
              />
            )}
            <Action
              title="Open in Browser"
              icon={Icon.Globe}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => run("Could not open the browser", () => openInBrowser(markdown))}
            />
            <Action
              title="Show HTML File in Finder"
              icon={Icon.Finder}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              onAction={() => run("Could not save the HTML file", () => revealHtmlFile(markdown))}
            />
          </ActionPanel.Section>
          {aiAvailable && (
            <ActionPanel.Section title="Raycast AI">
              <Action
                title={AI_TASKS.summarize.title}
                icon={Icon.BulletPoints}
                shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                onAction={() => push(<AIResult task="summarize" markdown={markdown} />)}
              />
              <ActionPanel.Submenu
                title="Translate to…"
                icon={Icon.Globe}
                shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
              >
                {TRANSLATION_LANGUAGES.map((language) => (
                  <Action
                    key={language}
                    title={language}
                    onAction={() => push(<AIResult task="translate" language={language} markdown={markdown} />)}
                  />
                ))}
              </ActionPanel.Submenu>
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Words" text={stats.words.toString()} />
          <Detail.Metadata.Label title="Characters" text={stats.characters.toString()} />
          <Detail.Metadata.Label title="Lines" text={stats.lines.toString()} />
          <Detail.Metadata.Label title="Headings" text={stats.headings.toString()} />
          <Detail.Metadata.Label title="Reading Time" text={formatReadingTime(stats.readingTimeMinutes)} />
        </Detail.Metadata>
      }
    />
  );
}
