import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, Toast, showToast, useNavigation } from "@raycast/api";
import { getFavicon, showFailureToast, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useRef, useState } from "react";
import { birdRequest } from "./auth";
import { route } from "./catalog";
import { dnsRecordMarkdown, domainDashboardUrl, domainMarkdown, sendingStatus } from "./domain-data";
import { deleteDomain } from "./domain-mutations";
import { display, FieldError, formBody, label, readPath } from "./forms";
import { useRows } from "./hooks";
import { ConnectionAction, needsCredentialRecovery, statusColor } from "./ui";
import { literal } from "./review";
import type { Values } from "./types";

export function Domains() {
  const [search, setSearch] = useState("");
  const {
    data = [],
    isLoading,
    error,
    pagination,
    revalidate,
    workspaceId,
  } = useRows(route("domains.list"), {}, { name: search, sort: "name", order: "asc" });
  return (
    <List
      searchBarPlaceholder="Search domains…"
      onSearchTextChange={setSearch}
      filtering={false}
      throttle
      isLoading={isLoading}
      pagination={pagination}
    >
      <List.EmptyView
        icon={Icon.Globe}
        title={error ? "Could Not Load Domains" : isLoading ? "Loading…" : "No Domains"}
        description={
          error?.message ?? (search ? "Try another domain name." : "Add a sending domain to get its DNS records.")
        }
        actions={
          <ActionPanel>
            {needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
            {!error && <Action.Push title="Add Domain" icon={Icon.Plus} target={<AddDomain onAdded={revalidate} />} />}
            {!error && (
              <Action.OpenInBrowser
                title="Open in Bird Dashboard"
                shortcut={Keyboard.Shortcut.Common.Open}
                url={domainDashboardUrl({}, workspaceId)}
              />
            )}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            {!needsCredentialRecovery(error) && <ConnectionAction onConnected={revalidate} />}
          </ActionPanel>
        }
      />
      {data.map(({ record }) => {
        const sending = sendingStatus(record);
        return (
          <List.Item
            key={display(record.id)}
            title={display(record.domain)}
            icon={getFavicon(`https://${display(record.domain)}`, {
              fallback: Icon.Globe,
            })}
            accessories={[
              {
                tag: {
                  value: sending.title,
                  color: statusColor(sending.status),
                },
                tooltip: `Ownership: ${label(display(record.status))}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Domain"
                  icon={Icon.Eye}
                  target={<DomainDetails record={record} workspaceId={workspaceId} onChanged={revalidate} />}
                />
                <Action.Push
                  title="View DNS Records"
                  icon={Icon.List}
                  target={<DomainDetails record={record} workspaceId={workspaceId} dns onChanged={revalidate} />}
                />
                <Action.Push
                  title="Add Domain"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={<AddDomain onAdded={revalidate} />}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
                <Action.CopyToClipboard
                  title="Copy Domain Name"
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  content={display(record.domain)}
                />
                <Action.OpenInBrowser
                  title="Open in Bird Dashboard"
                  shortcut={Keyboard.Shortcut.Common.Open}
                  url={domainDashboardUrl(record, workspaceId)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function DomainDetails({
  record,
  workspaceId,
  dns = false,
  onChanged,
}: {
  record: Values;
  workspaceId?: string;
  dns?: boolean;
  onChanged: () => void;
}) {
  const [showDNS, setShowDNS] = useState(dns);
  const operation = route("domains.get");
  const { data, error, isLoading, revalidate } = usePromise(
    (id: string) => birdRequest(operation, { path: { [operation.pathFields[0].name]: id } }),
    [display(record.id)],
  );
  const [checked, setChecked] = useState<Values>();
  const [mutationError, setMutationError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const checkKey = useRef(randomUUID());
  const deleteKey = useRef(randomUUID());
  const { pop } = useNavigation();
  const value = checked ?? data ?? record;
  const failure = mutationError ?? (checked ? undefined : error);
  const refresh = () => {
    setChecked(undefined);
    setMutationError(undefined);
    void revalidate();
  };
  const authFailure = needsCredentialRecovery(failure);
  const actions = (extra?: React.ReactNode) => (
    <ActionPanel>
      {authFailure && <ConnectionAction onConnected={refresh} />}
      {extra}
      <Action
        title={showDNS ? "View Domain" : "View DNS Records"}
        icon={showDNS ? Icon.Globe : Icon.List}
        onAction={() => setShowDNS(!showDNS)}
      />
      <Action.OpenInBrowser
        title="Open Settings in Bird"
        shortcut={Keyboard.Shortcut.Common.Open}
        url={domainDashboardUrl(value, workspaceId)}
      />
      <ActionPanel.Section>
        <Action
          title="Check DNS"
          icon={Icon.ArrowClockwise}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "r" },
            Windows: { modifiers: ["ctrl", "shift"], key: "r" },
          }}
          onAction={async () => {
            if (locked.current) return;
            locked.current = true;
            setBusy(true);
            setMutationError(undefined);
            const toast = await showToast({
              style: Toast.Style.Animated,
              title: "Checking DNS…",
            });
            try {
              const verify = route("domains.verify");
              const result = await birdRequest(verify, {
                path: { [verify.pathFields[0].name]: value.id },
                idempotencyKey: checkKey.current,
              });
              setChecked(result);
              checkKey.current = randomUUID();
              toast.style = Toast.Style.Success;
              toast.title = "DNS Check Complete";
              toast.message = sendingStatus(result).title;
              onChanged();
            } catch (error) {
              const cause = error instanceof Error ? error : new Error(String(error));
              setMutationError(cause);
              toast.style = Toast.Style.Failure;
              toast.title = "Could Not Check DNS";
              toast.message = cause.message;
            } finally {
              locked.current = false;
              setBusy(false);
            }
          }}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Domain Name"
          shortcut={extra ? undefined : Keyboard.Shortcut.Common.Copy}
          content={display(value.domain)}
        />
        <Action.CopyToClipboard title="Copy Domain ID" content={display(value.id)} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Delete Domain"
          style={Action.Style.Destructive}
          icon={Icon.Trash}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            if (locked.current) return;
            locked.current = true;
            setBusy(true);
            setMutationError(undefined);
            try {
              if (await deleteDomain(value, deleteKey.current)) {
                await showToast({
                  style: Toast.Style.Success,
                  title: "Domain Deleted",
                });
                onChanged();
                pop();
              }
            } catch (error) {
              const cause = error instanceof Error ? error : new Error(String(error));
              setMutationError(cause);
              await showFailureToast(cause, {
                title: "Could Not Delete Domain",
              });
            } finally {
              locked.current = false;
              setBusy(false);
            }
          }}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
  if (failure)
    return (
      <Detail
        navigationTitle={display(value.domain)}
        isLoading={busy}
        markdown={`# Could Not Complete Request\n\n${literal(failure.message)}`}
        actions={actions()}
      />
    );
  if (showDNS) {
    const records = Array.isArray(value.dns_records) ? (value.dns_records as Values[]) : [];
    return (
      <List
        navigationTitle={`${display(value.domain)} · DNS Records`}
        isShowingDetail
        isLoading={isLoading || busy}
        searchBarPlaceholder="Search DNS records…"
      >
        <List.EmptyView title="No DNS Records" actions={actions()} />
        {records.map((item, index) => (
          <List.Item
            key={`${display(item.host)}:${index}`}
            title={label(display(item.purpose)) || display(item.type)}
            subtitle={display(item.type)}
            keywords={[display(item.host), display(item.value), display(item.purpose)]}
            icon={{
              source: item.status === "verified" ? Icon.CheckCircle : Icon.Globe,
              tintColor: statusColor(display(item.status)),
            }}
            detail={
              <List.Item.Detail
                markdown={dnsRecordMarkdown(item)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Status" text={label(display(item.status))} />
                    <List.Item.Detail.Metadata.Label
                      title="Record"
                      text={
                        item.state === "pending"
                          ? "Pending change"
                          : item.state === "deprecated"
                            ? "Previous configuration"
                            : "Current configuration"
                      }
                    />
                    <List.Item.Detail.Metadata.Label title="Required" text={item.optional ? "No" : "Yes"} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={actions(
              <>
                <Action.CopyToClipboard
                  title="Copy Value"
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  content={display(item.value)}
                />
                <Action.CopyToClipboard title="Copy Name / Host" content={display(item.name)} />
                <Action.CopyToClipboard title="Copy Full Hostname" content={display(item.host)} />
                <Action.CopyToClipboard title="Copy Record Type" content={display(item.type)} />
              </>,
            )}
          />
        ))}
      </List>
    );
  }
  return (
    <Detail
      navigationTitle={display(value.domain)}
      isLoading={isLoading || busy}
      markdown={domainMarkdown(value)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Domain"
            text={display(value.domain)}
            icon={getFavicon(`https://${display(value.domain)}`, {
              fallback: Icon.Globe,
            })}
          />
          <Detail.Metadata.Label title="Ownership" text={label(display(value.status))} />
          {[
            ["sending", "Sending"],
            ["return_path", "Return Path / SPF"],
            ["dmarc", "DMARC"],
            ["tracking", "Tracking"],
            ["inbound", "Receiving"],
          ].map(([key, title]) => (
            <Detail.Metadata.TagList key={key} title={title}>
              <Detail.Metadata.TagList.Item
                text={label(display(readPath(value, `capabilities.${key}.status`))) || "Unavailable"}
                color={statusColor(display(readPath(value, `capabilities.${key}.status`)))}
              />
            </Detail.Metadata.TagList>
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Last Checked"
            text={value.last_checked_at ? new Date(display(value.last_checked_at)).toLocaleString() : "Not checked yet"}
          />
        </Detail.Metadata>
      }
      actions={actions()}
    />
  );
}

function AddDomain({ onAdded }: { onAdded: () => void }) {
  const operation = route("domains.create");
  const {
    data: workspace,
    isLoading: loadingWorkspace,
    error: workspaceError,
    revalidate: retryWorkspace,
  } = usePromise(async () => {
    const value = await birdRequest(route("workspace.get"));
    if (typeof value.id !== "string" || !value.id)
      throw new Error("Bird did not identify the workspace. Reopen this draft after reconnecting.");
    return { id: value.id, name: String(value.name || value.id) };
  });
  const field = operation.body.find((field) => field.name === "domain")!;
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const attempts = useRef(new Map<string, string>());
  const locked = useRef(false);
  const { push, pop } = useNavigation();
  return (
    <Form
      navigationTitle="Add Domain"
      isLoading={busy || loadingWorkspace}
      actions={
        <ActionPanel>
          {workspaceError ? (
            <Action title="Retry Workspace Lookup" icon={Icon.ArrowClockwise} onAction={() => retryWorkspace()} />
          ) : (
            <Action.SubmitForm
              title="Add Domain"
              icon={Icon.Plus}
              onSubmit={async () => {
                if (locked.current || !workspace) return;
                setError(undefined);
                setFailure(undefined);
                let body: Values;
                try {
                  body = formBody(operation.body, {
                    domain: name.trim().toLowerCase(),
                  });
                } catch (error) {
                  if (error instanceof FieldError) setError(error.message);
                  return;
                }
                const domain = display(body.domain);
                let idempotencyKey = attempts.current.get(domain);
                if (!idempotencyKey) {
                  idempotencyKey = randomUUID();
                  attempts.current.set(domain, idempotencyKey);
                }
                locked.current = true;
                setBusy(true);
                try {
                  const result = await birdRequest(
                    operation,
                    {
                      body,
                      idempotencyKey,
                    },
                    workspace.id,
                  );
                  onAdded();
                  pop();
                  push(<DomainDetails record={result} workspaceId={workspace.id} onChanged={onAdded} />);
                  await showToast({
                    style: Toast.Style.Success,
                    title: "Domain Added",
                    message: "Open DNS Records to finish setup.",
                  });
                } catch (error) {
                  const cause = error instanceof Error ? error : new Error(String(error));
                  setFailure(cause);
                  await showFailureToast(cause, {
                    title: "Could Not Add Domain",
                  });
                } finally {
                  locked.current = false;
                  setBusy(false);
                }
              }}
            />
          )}
          {needsCredentialRecovery(failure) && <ConnectionAction onConnected={() => setFailure(undefined)} />}
        </ActionPanel>
      }
    >
      <Form.Description title="Workspace" text={workspace?.name ?? workspaceError?.message ?? "Loading workspace…"} />
      <Form.TextField
        id={field.name}
        title="Domain"
        placeholder="mail.example.com"
        value={name}
        onChange={(next) => {
          setName(next);
          setError(undefined);
        }}
        error={error}
        info={field.description}
      />
      <Form.Description text="Use a dedicated subdomain, such as mail.example.com. Bird will provide the DNS records to publish at your DNS provider." />
      {failure && <Form.Description title="Could Not Add Domain" text={failure.message} />}
    </Form>
  );
}
