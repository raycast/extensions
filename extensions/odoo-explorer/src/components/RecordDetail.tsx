import { Action, ActionPanel, Detail, Icon, openExtensionPreferences, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { buildDetailMarkdown, pickDetailFields } from "../lib/detail";
import { isAbortError } from "../lib/errors";
import { ModelConfig, OdooRecord } from "../lib/types";
import { buildRecordUrl } from "../lib/url";
import ConnectionGuard, { ConnectionContext } from "./ConnectionGuard";
import ErrorView from "./ErrorView";
import ProfileSwitcher from "./ProfileSwitcher";

interface Props {
  config: ModelConfig;
  recordId: number;
}

export default function RecordDetail({ config, recordId }: Props) {
  return (
    <ConnectionGuard>
      {(context) => <RecordDetailContent config={config} recordId={recordId} {...context} />}
    </ConnectionGuard>
  );
}

function RecordDetailContent({ config, recordId, profile, client, reload }: Props & ConnectionContext) {
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async (model: string, id: number, profileId: string) => {
      void profileId;
      const meta = await client.fieldsGet(model).catch(() => ({}));
      const fields = pickDetailFields(config, meta);
      const record = await client.getRecord<OdooRecord>(
        model,
        id,
        fields,
        abortable.current?.signal,
        config.optionalFields,
      );
      return { record, meta, fields };
    },
    [config.model, recordId, profile.id],
    { abortable, onError: () => undefined },
  );

  if (error && !isAbortError(error)) {
    return (
      <ErrorView
        error={error}
        context={{ model: config.model, notInstalledHint: config.notInstalledHint }}
        profile={profile}
        onRetry={() => revalidate()}
        onProfilesChanged={reload}
      />
    );
  }

  const record = data?.record;
  const meta = data?.meta ?? {};
  const fields = data?.fields ?? pickDetailFields(config, {});
  const { title, markdown } = record ? buildDetailMarkdown(record, fields, meta, config) : { title: "", markdown: "" };
  const url = buildRecordUrl(profile.url, config.model, recordId);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={title || `${config.title} #${recordId}`}
      markdown={record ? markdown : ""}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in Odoo" url={url} icon={Icon.Globe} />
            <Action.CopyToClipboard title="Copy Record URL" content={url} icon={Icon.CopyClipboard} />
            <Action.CopyToClipboard
              title="Copy JSON"
              content={JSON.stringify(record ?? {}, null, 2)}
              icon={Icon.CopyClipboard}
            />
            <Action.CopyToClipboard title="Copy ID" content={String(recordId)} icon={Icon.CopyClipboard} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => revalidate()}
            />
            <Action.Push title="Switch Profile" icon={Icon.Switch} target={<ProfileSwitcher onChanged={reload} />} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
