import { useRef } from "react";
import { Action, ActionPanel, Detail, Keyboard, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getErrorPresentation } from "../lib/errors";
import { escapeMarkdownText, formatShortDate } from "../lib/format";
import { readPrivateMessage } from "../lib/service";
import type { ExtensionPreferences, PmFolder } from "../lib/types";
import { useSessionVersion } from "../lib/use-session-version";
import { RuTrackerCommonSection } from "./CommonActions";

interface PmDetailViewProps {
  pmId: number;
  folder: PmFolder;
  subjectHint: string;
}

const FOLDER_LABELS: Record<PmFolder, string> = {
  inbox: "Inbox",
  sentbox: "Sent",
  outbox: "Outbox",
  savebox: "Saved",
};

/** Pushed detail view displaying a single RuTracker private message (`privmsg.php?mode=read`). */
export function PmDetailView({ pmId, folder, subjectHint }: PmDetailViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const sessionVersion = useSessionVersion();

  const { data, error, isLoading, revalidate } = usePromise(
    async (id: number, pmFolder: PmFolder, _sv: number) => {
      void _sv;
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return readPrivateMessage(prefs, id, pmFolder, abortable.current?.signal);
    },
    [pmId, folder, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Private Message" },
    },
  );

  const errInfo = error && !data ? getErrorPresentation(error) : null;
  let markdown: string;
  if (errInfo) {
    markdown = `# ${escapeMarkdownText(errInfo.title)}\n\n${escapeMarkdownText(errInfo.message)}`;
  } else if (data) {
    markdown = `# ${escapeMarkdownText(data.subject)}\n\n${data.text || "_This message has no text body._"}`;
  } else {
    markdown = `# ${escapeMarkdownText(subjectHint)}\n\n_Loading private message..._`;
  }

  const navTitle = (data?.subject ?? subjectHint).slice(0, 52);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navTitle}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            {data.from && <Detail.Metadata.Label title="From" text={data.from} />}
            {data.to && <Detail.Metadata.Label title="To" text={data.to} />}
            {data.date && <Detail.Metadata.Label title="Date" text={formatShortDate(data.date)} />}
            <Detail.Metadata.Label title="Folder" text={FOLDER_LABELS[data.folder ?? folder]} />
            <Detail.Metadata.Label title="Message ID" text={`#${data.pm_id}`} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {data && (
            <ActionPanel.Section title="Message">
              <Action.OpenInBrowser title="Open Message in Browser" url={data.url} />
              <Action.CopyToClipboard title="Copy Message Text" content={data.text} concealed />
              <Action.CopyToClipboard
                title="Copy Message URL"
                content={data.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel.Section>
          )}
          <RuTrackerCommonSection
            onRefresh={revalidate}
            showClearCache={false}
            promoteCookies={Boolean(errInfo?.needsCookies)}
            promotePreferences={Boolean(errInfo && !errInfo.needsCookies && errInfo.needsPreferences)}
            primaryRefresh={!data && !errInfo?.needsCookies && !errInfo?.needsPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
