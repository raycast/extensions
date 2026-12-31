import { Action, ActionPanel, Detail, Icon, openExtensionPreferences, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useRef } from "react";
import {
  buildDetailMarkdown,
  detailRelationFields,
  formatDetailRelationRows,
  pickDetailFields,
  DetailRelationRow,
} from "../lib/detail";
import { isAbortError, OdooError, toUserMessage } from "../lib/errors";
import { getProfileById } from "../lib/profiles";
import { raycastStore } from "../lib/raycast-storage";
import { createClientForProfile } from "../lib/runtime";
import { FieldMeta, ModelConfig, OdooRecord, Profile } from "../lib/types";
import { buildRecordUrl } from "../lib/url";
import ErrorView from "./ErrorView";
import ProfileSwitcher from "./ProfileSwitcher";

async function loadDetailRelationRows(
  client: ReturnType<typeof createClientForProfile>,
  config: ModelConfig,
  record: OdooRecord,
): Promise<DetailRelationRow[]> {
  const rows: DetailRelationRow[] = [];
  for (const relation of config.detailRelations ?? []) {
    const value = record[relation.field];
    const ids = Array.isArray(value) ? value.filter((id): id is number => typeof id === "number") : [];
    if (ids.length === 0) {
      continue;
    }
    const related = await client.searchRead<OdooRecord>(relation.model, [["id", "in", ids]], {
      fields: relation.fields ?? ["display_name"],
      order: "id asc",
    });
    const byId = new Map(related.map((item) => [item.id, item]));
    const ordered = ids.map((id) => byId.get(id)).filter((item): item is OdooRecord => Boolean(item));
    rows.push(...formatDetailRelationRows(ordered, relation));
  }
  return rows;
}

interface Props {
  config: ModelConfig;
  recordId: number;
  profileId: string;
  onProfilesChanged?: () => void;
}

export default function RecordDetail({ config, recordId, profileId, onProfilesChanged }: Props) {
  const abortable = useRef<AbortController>(null);
  const profileState = usePromise(async (id: string) => getProfileById(raycastStore, id), [profileId], {
    onError: () => undefined,
  });
  const profile = profileState.data ?? undefined;

  const recordState = usePromise(
    async (model: string, id: number, sourceProfile: Profile | null) => {
      if (!sourceProfile) {
        throw new OdooError("not_found", "The Odoo profile for this record is no longer available.");
      }
      const client = createClientForProfile(sourceProfile);
      const meta = await client.fieldsGet(model).catch((): Record<string, FieldMeta> => ({}));
      const fields = pickDetailFields(config, meta);
      const metaLoaded = Object.keys(meta).length > 0;
      const relationFields = detailRelationFields(config).filter(
        (field) => !fields.includes(field) && (!metaLoaded || Boolean(meta[field])),
      );
      const signal = abortable.current?.signal;
      const record = await client.getRecord<OdooRecord>(
        model,
        id,
        [...fields, ...relationFields],
        signal,
        config.optionalFields,
      );
      return { record, meta, fields, client };
    },
    [config.model, recordId, profile ?? null],
    { abortable, execute: profile !== undefined, onError: () => undefined },
  );

  const recordData = recordState.data;
  const relationsState = usePromise(
    async (data: { client: ReturnType<typeof createClientForProfile>; record: OdooRecord } | undefined) => {
      if (!data) {
        return [];
      }
      return loadDetailRelationRows(data.client, config, data.record);
    },
    [recordData],
    {
      execute: Boolean(recordData && (config.detailRelations?.length ?? 0) > 0),
      onError: () => undefined,
    },
  );

  const reload = useCallback(() => {
    void profileState.revalidate();
    void recordState.revalidate();
    void relationsState.revalidate();
  }, [profileState.revalidate, recordState.revalidate, relationsState.revalidate]);

  const handleProfilesChanged = useCallback(() => {
    void profileState.revalidate();
    onProfilesChanged?.();
  }, [profileState.revalidate, onProfilesChanged]);

  const missingProfile = !profileState.isLoading && !profileState.error && profileState.data === null;
  const profileError = profileState.error && !isAbortError(profileState.error) ? profileState.error : undefined;
  const recordError = recordState.error && !isAbortError(recordState.error) ? recordState.error : undefined;

  if (profileError || recordError || missingProfile) {
    return (
      <ErrorView
        error={
          recordError ??
          profileError ??
          new OdooError("not_found", "The Odoo profile for this record is no longer available.")
        }
        context={{ model: config.model, notInstalledHint: config.notInstalledHint }}
        profile={profile}
        onRetry={reload}
        onProfilesChanged={handleProfilesChanged}
      />
    );
  }

  const record = recordState.data?.record;
  const meta = recordState.data?.meta ?? {};
  const fields = recordState.data?.fields ?? pickDetailFields(config, {});
  const relationError = relationsState.error && !isAbortError(relationsState.error) ? relationsState.error : undefined;
  const relationRows: DetailRelationRow[] = [...(relationsState.data ?? [])];
  if (relationError) {
    relationRows.push({
      label: "Attributes",
      value: `Could not load attributes (${toUserMessage(relationError).title}). Choose Retry Attributes to try again.`,
    });
  }
  const { title, markdown } = record
    ? buildDetailMarkdown(record, fields, meta, config, relationRows)
    : { title: "", markdown: "" };
  const url = profile ? buildRecordUrl(profile.url, config.model, recordId) : "";

  return (
    <Detail
      isLoading={profileState.isLoading || recordState.isLoading}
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
            {relationError ? (
              <Action
                title="Retry Attributes"
                icon={Icon.ArrowClockwise}
                onAction={() => void relationsState.revalidate()}
              />
            ) : null}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => reload()}
            />
            <Action.Push
              title="Switch Profile"
              icon={Icon.Switch}
              target={<ProfileSwitcher onChanged={handleProfilesChanged} />}
            />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
