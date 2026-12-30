import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  List,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { createAccessKey, listAccessKeys, revokeAccessKey, writeProtectionStatus } from "./api/tscli";
import { ErrorList, launchRecoveryCommand } from "./components/ErrorList";
import { relTime } from "./lib/format";
import { AccessKey } from "./types";

interface CreateKeyValues {
  description: string;
  expiry: string;
  ownerMode: string; // "user" | "tag"
  ephemeral: boolean;
  preauthorized: boolean;
  reusable: boolean;
  tags: string;
}

/**
 * N5 — Tailnet access (auth) keys. `auth_keys` read+write is granted.
 * Create is deliberately minimal: description + expiry + ephemeral (default),
 * with an explicit security note; preauthorized/reusable are opt-in.
 * Forms open via `Action.Push` — `Action.onAction` returning a JSX <Form> is a
 * silent no-op (Raycast only calls it as a handler).
 */
function CreateKeyForm({ onCreated }: { onCreated: (secret?: string) => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create"
            onSubmit={async (v: CreateKeyValues) => {
              try {
                const tags = (v.tags ?? "")
                  .split(/[,\s]+/)
                  .map((t) => t.trim())
                  .filter(Boolean);
                if (v.ownerMode === "tag" && tags.length === 0) {
                  // verified API rule (400): tailnet/tag-owned keys must carry ≥1 tag
                  await showToast({
                    style: Toast.Style.Failure,
                    title: "Tags required for tag-owned keys",
                    message:
                      "Set at least one tag (must be allowed on the OAuth client), e.g. tag:ci — or switch Owner to user-owned.",
                  });
                  return false;
                }
                const res = await createAccessKey({
                  description: v.description,
                  expiry: v.expiry || "720h",
                  ephemeral: v.ephemeral,
                  preauthorized: v.preauthorized,
                  reusable: v.reusable,
                  // user-owned = send no tags (tscli 0.12 has no --user; ownership
                  // then follows the credential tscli is configured with)
                  tags: v.ownerMode === "user" ? [] : tags,
                });
                onCreated(res.secret);
                // Pop only this form (not popToRoot, which closes the whole window):
                // the list's "Newly created — copy now" section must stay reachable.
                pop();
              } catch (e) {
                // never fail silently — surface the adapter error and keep the form open
                const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
                await showToast({ style: Toast.Style.Failure, title: "tscli failed", message: msg.slice(0, 200) });
                return false;
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="The secret is shown once. Prefer ephemeral keys for one-shot device joins." />
      <Form.TextField
        id="description"
        title="Description"
        placeholder="What this key is for"
        info="Short label, ≤50 chars"
        defaultValue="raycast ephemeral"
      />
      <Form.TextField
        id="expiry"
        title="Expiry"
        info="Duration like 24h / 720h (default 720h)"
        defaultValue="720h"
        placeholder="90"
      />
      <Form.Dropdown id="ownerMode" title="Owner">
        <Form.Dropdown.Item value="tag" title="Tag-owned (tailnet) — requires tags" />
        <Form.Dropdown.Item
          value="user"
          title="User-owned (no tags) — needs a full-access API key credential (trust credentials can't)"
        />
      </Form.Dropdown>
      <Form.Checkbox id="ephemeral" label="Ephemeral (device removed on logout)" defaultValue={true} />
      <Form.Checkbox id="reusable" label="Reusable" defaultValue={false} />
      <Form.Checkbox id="preauthorized" label="Preauthorized (skip device approval)" defaultValue={false} />
      <Form.TextField
        id="tags"
        title="Tags"
        placeholder="tag:server, tag:prod"
        info="For tag-owned keys: space/comma separated, e.g. tag:ci (must be preselected on the OAuth client). Ignored for user-owned keys."
        defaultValue=""
      />
    </Form>
  );
}

function RevokeKeyForm({ k, onRevoked }: { k: AccessKey; onRevoked: () => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Confirm Revoke"
            style={Action.Style.Destructive}
            onSubmit={async () => {
              try {
                await revokeAccessKey(k.id);
                // toast, not HUD (HUD hides Raycast); settling pops back to the list
                await showToast({ style: Toast.Style.Success, title: "Key revoked", message: k.id });
                onRevoked();
                pop();
              } catch (e) {
                const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
                await showToast({ style: Toast.Style.Failure, title: "tscli failed", message: msg.slice(0, 200) });
                return false;
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`Revoke auth key ${k.keyPrefix ?? k.id}? Devices that already joined with it are unaffected, but it can no longer authenticate new devices. This cannot be undone.`}
      />
    </Form>
  );
}

export default function Keys() {
  const { data, isLoading, error, revalidate } = usePromise(() => listAccessKeys(), []);
  const { data: wp } = usePromise(() => writeProtectionStatus(), []);
  const [justCreated, setJustCreated] = useState<string | undefined>();
  // Controlled selection so returning from the create form lands on the new-key row,
  // not on the "Create auth key…" row the user submitted from.
  const [selectedId, setSelectedId] = useState<string | undefined>();

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Access Keys" />;

  const keys = data ?? [];
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter keys…"
      selectedItemId={selectedId}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
    >
      {wp?.on && (
        <List.Section title="Write Protection: ON">
          <List.Item
            id="wp-lock"
            title="Create/revoke are currently blocked (read-only)"
            subtitle="Turn the guard off in the Write Protection command to mutate keys"
            icon={Icon.Lock}
            actions={
              <ActionPanel>
                <Action
                  title="Open Write Protection"
                  icon={Icon.LockUnlocked}
                  onAction={() => launchRecoveryCommand("write-protection", "Could not open Write Protection")}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {justCreated && (
        <List.Section title="Newly created — copy now, shown once">
          <List.Item
            id="just-created"
            title="Auth key created"
            subtitle="Copy the secret; it is not retrievable again"
            icon={Icon.Key}
            accessories={[{ text: justCreated.slice(0, 18) + "…" }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Key" content={justCreated} concealed icon={Icon.Clipboard} />
                <Action
                  title="Dismiss"
                  icon={Icon.Xmark}
                  onAction={() => {
                    setJustCreated(undefined);
                    setSelectedId(undefined);
                  }}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title={`Access Keys · ${keys.length}`}>
        {keys.map((k) => (
          <KeyRow key={k.id} k={k} onRevoke={() => void revalidate()} />
        ))}
        {keys.length === 0 && !justCreated && (
          <List.Item
            id="empty"
            title="No auth keys"
            subtitle="Create an ephemeral key for a one-shot device join."
            icon={Icon.Info}
          />
        )}
        <List.Item
          id="create"
          title="Create auth key…"
          icon={Icon.Plus}
          keywords={["create", "add", "new"]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Auth Key"
                icon={Icon.Plus}
                target={
                  <CreateKeyForm
                    onCreated={async (secret) => {
                      if (secret) {
                        setJustCreated(secret);
                        setSelectedId("just-created");
                        // showToast (not showHUD): HUD hides Raycast, which would
                        // dismiss the window before the one-time secret row can be used.
                        // The toast carries the copy action so attention and action coincide.
                        await showToast({
                          style: Toast.Style.Success,
                          title: "Auth key created",
                          message: "Copy the secret now — it is shown only once.",
                          primaryAction: {
                            title: "Copy Key",
                            onAction: async (toast) => {
                              await Clipboard.copy(secret, { concealed: true });
                              toast.hide();
                            },
                          },
                        });
                      } else {
                        await showToast({
                          style: Toast.Style.Success,
                          title: "Auth key created",
                          message: "Secret not surfaced — check the admin console.",
                        });
                      }
                      void revalidate();
                    }}
                  />
                }
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function KeyRow({ k, onRevoke }: { k: AccessKey; onRevoke: () => void }) {
  const used = relTime(k.lastUsed);
  const subtitle = [
    k.description || "(no description)",
    k.created ? `created ${relTime(k.created)}` : "",
    used ? `used ${used}` : "",
    k.expires ? `expires ${k.expires.slice(0, 10)}` : "no expiry",
  ]
    .filter(Boolean)
    .join(" · ");
  const md = [
    `# ${k.description || k.id}`,
    "",
    `- ID: \`${k.id}\``,
    `- Prefix: ${k.keyPrefix ?? "—"}`,
    `- Mode: ${k.mode ?? "—"}`,
    `- Ephemeral: ${k.ephemeral ?? "?"} · Reusable: ${k.reusable ?? "?"} · Preauthorized: ${k.preauthorized ?? "?"}`,
    `- Tags: ${k.tags?.join(", ") || "—"}`,
    `- Created: ${k.created ?? "—"} · Expires: ${k.expires ?? "—"} · LastUsed: ${k.lastUsed ?? "—"}`,
  ].join("\n");

  return (
    <List.Item
      id={k.id}
      title={k.description || k.keyPrefix || k.id}
      subtitle={subtitle}
      icon={k.preauthorized ? Icon.Key : Icon.Lock}
      accessories={[{ text: k.ephemeral ? "ephemeral" : "static" }]}
      keywords={[k.keyPrefix ?? "", ...(k.tags ?? [])]}
      actions={
        <ActionPanel>
          <Action.Push title="Key Detail" icon={Icon.Eye} target={<Detail markdown={md} />} />
          {k.keyPrefix && (
            <Action.CopyToClipboard title="Copy Key Prefix" content={k.keyPrefix} icon={Icon.Clipboard} />
          )}
          <Action.Push title="Revoke Key" icon={Icon.Trash} target={<RevokeKeyForm k={k} onRevoked={onRevoke} />} />
          <Action.OpenInBrowser
            title="Open in Admin Console"
            url="https://login.tailscale.com/admin/settings/keys"
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    />
  );
}
