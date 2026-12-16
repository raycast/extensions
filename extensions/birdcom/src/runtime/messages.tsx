import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { createDeeplink, FormValidation, useCachedState, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import { channels, parseChannel, route, type Channel } from "./catalog";
import { birdRequest } from "./auth";
import { dashboardMessagesUrl, dashboardTemplatesUrl } from "./dashboard";
import { ExpectedWorkspaceMismatchError, useRows, type ExpectedWorkspace } from "./hooks";
import { display, displayAddress, FieldError, formBody, formValues, label, readPath } from "./forms";
import { literal } from "./review";
import { contentMarkdown, formattedDate, messageTitle } from "./presentation";
import {
  APIResponse,
  channelIcons,
  ConnectionAction,
  needsCredentialRecovery,
  statusColor,
  StatusMetadata,
} from "./ui";
import { InputFields } from "./fields";
import { SendForm } from "./compose";
import type { Values } from "./types";

function parseExpectedWorkspace(launchContext?: {
  workspaceId?: unknown;
  workspaceName?: unknown;
}): ExpectedWorkspace | undefined {
  const id = typeof launchContext?.workspaceId === "string" ? launchContext.workspaceId.trim() : "";
  if (!id) return undefined;
  const name = typeof launchContext?.workspaceName === "string" ? launchContext.workspaceName.trim() : "";
  return name ? { id, name } : { id };
}

export function Messages({
  templates = false,
  navigationTitle,
  launchContext,
}: {
  templates?: boolean;
  navigationTitle?: string;
  launchContext?: { channel?: unknown; workspaceId?: unknown; workspaceName?: unknown };
}) {
  const contextChannel = parseChannel(launchContext?.channel);
  const contextWorkspace = parseExpectedWorkspace(launchContext);
  const contextKey = JSON.stringify([
    contextChannel ?? null,
    contextWorkspace?.id ?? null,
    contextWorkspace?.name ?? null,
  ]);
  const [cachedChannel, setCachedChannel] = useCachedState<Channel>(
    templates ? "templates-channel" : "messages-channel",
    "email",
  );
  const [selectedChannel, setSelectedChannel] = useState<Channel | undefined>(contextChannel);
  const [expectedWorkspace, setExpectedWorkspace] = useState<ExpectedWorkspace | undefined>(contextWorkspace);
  const [filters, setFilters] = useState<Values>({});
  const [previousContextKey, setPreviousContextKey] = useState(contextKey);
  if (contextKey !== previousContextKey) {
    setPreviousContextKey(contextKey);
    setExpectedWorkspace(contextWorkspace);
    if (contextChannel) {
      setSelectedChannel(contextChannel);
      setFilters({});
    }
  }
  const channel = parseChannel(selectedChannel ?? cachedChannel) ?? "email";
  const channelInfo = channels.find((item) => item.id === channel)!;
  const operation = route(templates ? channelInfo.templates : `${channel}.list`);
  const {
    data = [],
    isLoading,
    error,
    pagination,
    revalidate,
    workspaceId,
  } = useRows(operation, {}, filters, expectedWorkspace);
  const workspaceMismatch = error instanceof ExpectedWorkspaceMismatchError ? error : undefined;
  const filtered = Object.keys(filters).length > 0;
  const quicklinkAction = (
    <Action.CreateQuicklink
      title="Create Quicklink"
      quicklink={{
        name: `Search ${channelInfo.title} ${templates ? "Templates" : "Messages"}`,
        link: createDeeplink({
          command: templates ? "templates" : "messages",
          context: { channel },
        }),
      }}
    />
  );
  const filterActions = (
    <ActionPanel.Section title="Results">
      {pagination?.hasMore && !isLoading && (
        <Action title="Load More" icon={Icon.ArrowDown} onAction={pagination.onLoadMore} />
      )}
      <Action.Push
        title="Filter Results"
        icon={Icon.Filter}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "f" },
          Windows: { modifiers: ["ctrl", "shift"], key: "f" },
        }}
        target={<Filters operationName={operation.name} initialValues={filters} onApply={setFilters} />}
      />
      {filtered && <Action title="Clear Filters" icon={Icon.XMarkCircle} onAction={() => setFilters({})} />}
      <Action
        title="Refresh"
        onAction={revalidate}
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
    </ActionPanel.Section>
  );
  return (
    <List
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder={templates ? "Search loaded templates…" : "Search loaded messages…"}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Channel"
          value={channel}
          onChange={(value) => {
            const next = parseChannel(value) ?? "email";
            setSelectedChannel(next);
            setCachedChannel(next);
            setFilters({});
          }}
        >
          {channels.map((item) => (
            <List.Dropdown.Item key={item.id} value={item.id} title={item.title} icon={channelIcons[item.id]} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={
          workspaceMismatch
            ? Icon.Building
            : error
              ? Icon.ExclamationMark
              : templates
                ? Icon.Document
                : channelIcons[channel]
        }
        title={
          workspaceMismatch
            ? "Connected Workspace Changed"
            : error
              ? `Could Not Load ${templates ? "Templates" : "Messages"}`
              : isLoading
                ? "Loading…"
                : pagination?.hasMore
                  ? "More Results to Search"
                  : filtered
                    ? "No Matching Results"
                    : templates
                      ? "No Templates Yet"
                      : "No Messages Yet"
        }
        description={
          error?.message ??
          (pagination?.hasMore
            ? "Choose Load More to continue searching."
            : filtered
              ? "Change or clear your filters."
              : templates
                ? "Create and publish a template in Bird to use it here."
                : "Messages for this channel will appear here.")
        }
        actions={
          workspaceMismatch ? (
            <ActionPanel>
              <Action
                title={
                  workspaceMismatch.connectedWorkspaceName
                    ? `Show ${workspaceMismatch.connectedWorkspaceName} ${templates ? "Templates" : "Messages"}`
                    : `Show Connected Workspace ${templates ? "Templates" : "Messages"}`
                }
                icon={templates ? Icon.Document : channelIcons[channel]}
                onAction={() => setExpectedWorkspace(undefined)}
              />
              <ConnectionAction onConnected={revalidate} />
              <Action
                title="Refresh"
                onAction={revalidate}
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
              {quicklinkAction}
            </ActionPanel>
          ) : (
            <ActionPanel>
              {needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
              {!error && !templates && (
                <Action.Push
                  title="Send Message"
                  icon={Icon.ArrowUp}
                  target={<SendForm channel={channel} onSent={revalidate} />}
                />
              )}
              {!error && templates && (
                <Action.OpenInBrowser
                  title="Open Bird Dashboard"
                  shortcut={Keyboard.Shortcut.Common.Open}
                  url={dashboardTemplatesUrl(channel, workspaceId)}
                />
              )}
              {filterActions}
              {quicklinkAction}
              {!needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
            </ActionPanel>
          )
        }
      />
      {data.map(({ record, workspaceId: rowWorkspaceId }, index) => {
        const itemWorkspaceId = rowWorkspaceId ?? workspaceId;
        return (
          <List.Item
            key={String(record.id ?? index)}
            title={messageTitle(record, templates)}
            subtitle={
              templates
                ? display(record.description || record.slug)
                : displayAddress(record.to) || displayAddress(record.from)
            }
            keywords={[
              display(record.id),
              display(record.conversation_id),
              displayAddress(record.from),
              displayAddress(record.to),
              display(record.slug),
            ]}
            icon={channelIcons[channel]}
            accessories={[
              ...(record.status
                ? [
                    {
                      tag: {
                        value: label(display(record.status)),
                        color: statusColor(record.status),
                      },
                    },
                  ]
                : []),
              ...(record.created_at && !Number.isNaN(Date.parse(String(record.created_at)))
                ? [
                    {
                      date: new Date(String(record.created_at)),
                      tooltip: `Created ${formattedDate(record.created_at)}`,
                    },
                  ]
                : []),
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.Push
                    title={templates ? "View Template" : "View Message"}
                    icon={Icon.Eye}
                    target={
                      <MessageDetail
                        channel={channel}
                        record={record}
                        templates={templates}
                        workspaceId={itemWorkspaceId}
                      />
                    }
                  />
                  {templates ? (
                    record.status === "active" && (
                      <Action.Push
                        title="Use Template"
                        icon={Icon.ArrowUp}
                        target={
                          <SendForm
                            channel={channel}
                            initialValues={{ "template.id": record.id }}
                            onSent={revalidate}
                          />
                        }
                      />
                    )
                  ) : (
                    <Action.Push
                      title="Send Message"
                      icon={Icon.ArrowUp}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<SendForm channel={channel} onSent={revalidate} />}
                    />
                  )}
                </ActionPanel.Section>
                {filterActions}
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title={templates ? "Copy Template ID" : "Copy Message ID"}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    content={String(record.id ?? "")}
                  />
                  <Action.OpenInBrowser
                    title="Open Bird Dashboard"
                    shortcut={Keyboard.Shortcut.Common.Open}
                    url={
                      templates
                        ? dashboardTemplatesUrl(channel, itemWorkspaceId, record)
                        : dashboardMessagesUrl(channel, itemWorkspaceId, record)
                    }
                  />
                  {quicklinkAction}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export function MessageDetail({
  channel,
  record,
  templates,
  workspaceId,
}: {
  channel: Channel;
  record: Values;
  templates: boolean;
  workspaceId?: string;
}) {
  const operation = route(
    templates ? channels.find((item) => item.id === channel)!.templates.replace(/\.list$/, ".get") : `${channel}.get`,
  );
  const { data, isLoading, error, revalidate } = usePromise(
    async (id: string) => birdRequest(operation, { path: { [operation.pathFields[0].name]: id } }),
    [String(record.id)],
  );
  const value = data ?? record;
  const title = messageTitle(value, templates);
  const content = display(readPath(value, "text.body") || value.text || value.html);
  return (
    <Detail
      navigationTitle={title}
      isLoading={isLoading}
      markdown={
        error
          ? `# Could Not Load ${templates ? "Template" : "Message"}\n\n${literal(error.message)}`
          : contentMarkdown(value, templates)
      }
      metadata={
        !error && (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Channel"
              text={channels.find((item) => item.id === channel)!.title}
              icon={channelIcons[channel]}
            />
            <StatusMetadata value={value.status} />
            <Detail.Metadata.Separator />
            {(templates
              ? ["slug", "category", "scope", "live_default_language"]
              : ["from", "to", "cc", "bcc", "reply_to"]
            )
              .filter((key) => value[key] != null)
              .map((key) => (
                <Detail.Metadata.Label
                  key={key}
                  title={key === "live_default_language" ? "Default Language" : label(key)}
                  text={
                    ["from", "to", "cc", "bcc", "reply_to"].includes(key)
                      ? displayAddress(value[key])
                      : ["category", "scope"].includes(key)
                        ? label(display(value[key]))
                        : display(value[key])
                  }
                />
              ))}
            <Detail.Metadata.Separator />
            {value.created_at != null && (
              <Detail.Metadata.Label title="Created" text={formattedDate(value.created_at)} />
            )}
            {value.updated_at != null && (
              <Detail.Metadata.Label title="Updated" text={formattedDate(value.updated_at)} />
            )}
            <Detail.Metadata.Label title={templates ? "Template ID" : "Message ID"} text={display(value.id)} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {!error && (
            <ActionPanel.Section>
              {templates && value.status === "active" && (
                <Action.Push
                  title="Use Template"
                  icon={Icon.ArrowUp}
                  target={<SendForm channel={channel} initialValues={{ "template.id": value.id }} />}
                />
              )}
              {!templates && Boolean(content || value.subject) && (
                <Action.CopyToClipboard
                  title={content ? "Copy Message Content" : "Copy Subject"}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  content={content || display(value.subject)}
                />
              )}
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            {needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            {error && !needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
            <Action.OpenInBrowser
              title="Open Bird Dashboard"
              shortcut={Keyboard.Shortcut.Common.Open}
              url={
                templates
                  ? dashboardTemplatesUrl(channel, workspaceId, value)
                  : dashboardMessagesUrl(channel, workspaceId, value)
              }
            />
          </ActionPanel.Section>
          {!error && (
            <ActionPanel.Section>
              <Action.CopyToClipboard
                title={templates ? "Copy Template ID" : "Copy Message ID"}
                shortcut={!templates && Boolean(content || value.subject) ? undefined : Keyboard.Shortcut.Common.Copy}
                content={String(record.id)}
              />
              <Action.Push title="View API Response" icon={Icon.Code} target={<APIResponse value={value} />} />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}

function Filters({
  operationName,
  initialValues,
  onApply,
}: {
  operationName: string;
  initialValues: Values;
  onApply: (value: Values) => void;
}) {
  const operation = route(operationName);
  const { pop } = useNavigation();
  const fields = operation.query.filter(
    (field) => !["limit", "starting_after", "ending_before", "include_total"].includes(field.name),
  );
  const {
    values,
    reset: setValues,
    itemProps,
    setValidationError,
    handleSubmit,
  } = useForm<Values>({
    initialValues: formValues(operation.query, initialValues),
    validation: Object.fromEntries(
      fields.filter((field) => field.required).map((field) => [field.name, FormValidation.Required]),
    ),
    onSubmit: () => {
      try {
        onApply(formBody(fields, values));
        pop();
      } catch (error) {
        if (!(error instanceof FieldError)) throw error;
        setValidationError(error.field, error.message);
        return false;
      }
    },
  });
  return (
    <Form
      navigationTitle="Filter Results"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Filters" icon={Icon.Filter} onSubmit={() => handleSubmit(values)} />
        </ActionPanel>
      }
    >
      <InputFields fields={fields} values={values} setValues={setValues} itemProps={itemProps} />
    </Form>
  );
}
