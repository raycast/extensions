import { Action, ActionPanel, Form, Toast, popToRoot, showToast } from "@raycast/api";
import {
  createOAuthApp,
  createWebhook,
  OAuthAppInput,
  savePolicyBackup,
  setContact,
  setPolicy,
  setSettings,
  SettingsInput,
  updateOAuthApp,
  updateWebhook,
} from "../api/tscli";
import { ApiRecord } from "../types";
import { failureText } from "./DeviceForms";

/**
 * M3 batch-B write forms (N6/N8/N9/N10/N11). Pushed via Action.Push (onAction-
 * returned JSX renders nothing — Raycast gotcha). Write Protection is enforced in
 * the adapter (assertWritable), never here; destructive deletes use confirmAlert
 * in the calling command. Batch-B write scopes must be granted for these to reach
 * the API successfully.
 */
async function ok(title: string, detail?: string): Promise<void> {
  await showToast({ style: Toast.Style.Success, title, message: detail });
}
async function fail(e: unknown): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title: "Write failed", message: failureText(e) });
}
function splitList(s: string): string[] {
  return s
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}
function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** N8 policy whole-file replace; archives the pre-edit text first (FR-B5 archival). */
export function PolicyEditForm({ current, onSaved }: { current: string; onSaved: () => void }) {
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Replace Policy"
            onSubmit={async (v: { body: string }) => {
              try {
                const body = (v.body ?? "").trim();
                if (!body) throw new Error("policy body must not be empty");
                await savePolicyBackup(current);
                await setPolicy(body);
                await ok("Policy replaced", "Previous version archived — restore from the Policy view");
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="**Whole-file replace.** The current policy is archived automatically before applying. A bad ACL can lock devices/users out of the tailnet — review carefully. Write Protection must be OFF." />
      <Form.TextArea id="body" title="Policy (HuJSON / JSON)" defaultValue={current} />
    </Form>
  );
}

/** N9 tailnet settings (partial update). Fields absent from `current` are NOT sent,
 * so an unloaded settings object can never silently zero every toggle. */
export function SettingsForm({ current, onSaved }: { current: Record<string, unknown>; onSaved: () => void }) {
  const bool = (k: string) => current[k] === true;
  const has = (k: string) => current[k] !== undefined;
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Settings"
            onSubmit={async (v: Record<string, unknown>) => {
              try {
                const input: SettingsInput = {};
                if (has("devicesApprovalOn")) input.devicesApproval = !!v.devicesApproval;
                if (has("devicesAutoUpdatesOn")) input.devicesAutoUpdates = !!v.devicesAutoUpdates;
                if (has("usersApprovalOn")) input.usersApproval = !!v.usersApproval;
                if (has("postureIdentityCollectionOn")) input.postureIdentityCollection = !!v.postureIdentityCollection;
                if (has("regionalRoutingOn")) input.regionalRouting = !!v.regionalRouting;
                if (has("routeSelection")) input.routeSelection = str(v.routeSelection) || undefined;
                if (has("usersRoleAllowedToJoinExternalTailnets")) input.usersRoleAllowedToJoin = str(v.usersRoleJoin) || undefined;
                if (has("devicesKeyDurationDays")) {
                  const kd = parseInt(str(v.keyDuration), 10);
                  if (!Number.isNaN(kd)) input.devicesKeyDurationDays = kd;
                }
                if (Object.keys(input).length === 0) throw new Error("no settings loaded to edit (check feature_settings:read)");
                await setSettings(input);
                await ok("Settings saved");
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Tailnet-wide settings (partial update — only loaded fields are sent). Write Protection must be OFF. Network-flow logging is a paid feature and not exposed here." />
      <Form.Checkbox id="devicesApproval" label="Require device approval" defaultValue={bool("devicesApprovalOn")} />
      <Form.Checkbox id="devicesAutoUpdates" label="Enable device auto-updates" defaultValue={bool("devicesAutoUpdatesOn")} />
      <Form.Checkbox id="usersApproval" label="Require user approval" defaultValue={bool("usersApprovalOn")} />
      <Form.Checkbox id="postureIdentityCollection" label="Collect posture identity" defaultValue={bool("postureIdentityCollectionOn")} />
      <Form.Checkbox id="regionalRouting" label="Enable regional routing" defaultValue={bool("regionalRoutingOn")} />
      <Form.TextField
        id="keyDuration"
        title="Device key expiry (days, 1–180)"
        defaultValue={current.devicesKeyDurationDays != null ? String(current.devicesKeyDurationDays) : ""}
      />
      <Form.Dropdown id="routeSelection" title="Route selection" defaultValue={str(current.routeSelection) || "active-passive-failover"}>
        <Form.Dropdown.Item value="active-passive-failover" title="active-passive-failover" />
        <Form.Dropdown.Item value="regional-routing" title="regional-routing" />
        <Form.Dropdown.Item value="regional-routing-failover" title="regional-routing-failover" />
        <Form.Dropdown.Item value="magicroute" title="magicroute" />
      </Form.Dropdown>
      <Form.Dropdown
        id="usersRoleJoin"
        title="Role allowed to join external tailnets"
        defaultValue={str(current.usersRoleAllowedToJoinExternalTailnets) || "none"}
      >
        <Form.Dropdown.Item value="none" title="none" />
        <Form.Dropdown.Item value="admin" title="admin" />
        <Form.Dropdown.Item value="member" title="member" />
      </Form.Dropdown>
    </Form>
  );
}

/** N9 contact email update / verification resend. */
export function ContactEditForm({ onSaved }: { onSaved: () => void }) {
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Contact"
            onSubmit={async (v: Record<string, unknown>) => {
              try {
                const type = str(v.type) || "primary";
                const email = str(v.email);
                const resend = !!v.resend;
                if (!email && !resend) throw new Error("provide a new email or check “resend verification”");
                await setContact({ type, email: email || undefined, resend });
                await ok("Contact updated", `${type}${resend ? " · verification resent" : ""}`);
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Update a contact email or resend its verification email. Write Protection must be OFF." />
      <Form.Dropdown id="type" title="Contact type" defaultValue="primary">
        <Form.Dropdown.Item value="primary" title="primary (account)" />
        <Form.Dropdown.Item value="billing" title="billing" />
        <Form.Dropdown.Item value="security" title="security" />
      </Form.Dropdown>
      <Form.TextField id="email" title="New email (empty = only resend)" placeholder="name@example.com" />
      <Form.Checkbox id="resend" label="Resend verification email" defaultValue={false} />
    </Form>
  );
}

/** N10 create webhook. */
export function WebhookCreateForm({ onSaved }: { onSaved: () => void }) {
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Webhook"
            onSubmit={async (v: Record<string, unknown>) => {
              try {
                const url = str(v.url);
                if (!url) throw new Error("endpoint URL is required");
                await createWebhook({ url, provider: str(v.provider) || "generic", subscriptions: splitList(str(v.subscriptions)) });
                await ok("Webhook created", url);
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Create a tailnet webhook. Write Protection must be OFF (webhooks write scope)." />
      <Form.TextField id="url" title="Endpoint URL (required)" placeholder="https://example.com/hook" />
      <Form.Dropdown id="provider" title="Provider" defaultValue="generic">
        <Form.Dropdown.Item value="generic" title="generic" />
        <Form.Dropdown.Item value="slack" title="slack" />
        <Form.Dropdown.Item value="mattermost" title="mattermost" />
        <Form.Dropdown.Item value="googlechat" title="googlechat" />
        <Form.Dropdown.Item value="discord" title="discord" />
      </Form.Dropdown>
      <Form.TextField id="subscriptions" title="Event subscriptions (comma-separated)" placeholder="nodeCreated, nodeDeleted" />
    </Form>
  );
}

/** N10 update webhook subscriptions / rotate secret. */
export function WebhookEditForm({ id, current, onSaved }: { id: string; current: ApiRecord; onSaved: () => void }) {
  const subs = Array.isArray(current.subscriptions) ? (current.subscriptions as unknown[]).map(String).join(", ") : "";
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Update Webhook"
            onSubmit={async (v: Record<string, unknown>) => {
              try {
                const subscriptions = splitList(str(v.subscriptions));
                const rotate = !!v.rotate;
                if (subscriptions.length === 0 && !rotate) throw new Error("set subscriptions or check “rotate secret”");
                await updateWebhook({ id, subscriptions, rotate });
                await ok("Webhook updated", rotate ? "secret rotated" : `${subscriptions.length} subscription(s)`);
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Update subscriptions and/or rotate the webhook secret. Write Protection must be OFF." />
      <Form.TextField id="subscriptions" title="Event subscriptions (comma-separated)" defaultValue={subs} />
      <Form.Checkbox id="rotate" label="Rotate webhook secret" defaultValue={false} />
    </Form>
  );
}

/** N11 create OAuth app. */
export function OAuthAppCreateForm({ onSaved }: { onSaved: () => void }) {
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create OAuth App"
            onSubmit={async (v: Record<string, unknown>) => {
              try {
                const name = str(v.name);
                if (!name) throw new Error("name is required");
                const input: OAuthAppInput = {
                  name,
                  description: str(v.description) || undefined,
                  scopes: splitList(str(v.scopes)),
                  redirectUris: splitList(str(v.redirectUris)),
                };
                await createOAuthApp(input);
                await ok("OAuth app created", name);
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Create a tailnet OAuth app. Write Protection must be OFF (oauth_apps write scope)." />
      <Form.TextField id="name" title="Name (required)" placeholder="my-app" />
      <Form.TextField id="description" title="Description" />
      <Form.TextField id="scopes" title="Scopes (comma-separated)" placeholder="devices:core:read, dns:read" />
      <Form.TextField id="redirectUris" title="Redirect URIs (comma-separated)" placeholder="https://example.com/callback" />
    </Form>
  );
}

/** N11 update OAuth app. */
export function OAuthAppEditForm({ id, current, onSaved }: { id: string; current: ApiRecord; onSaved: () => void }) {
  const list = (k: string) => (Array.isArray(current[k]) ? (current[k] as unknown[]).map(String).join(", ") : "");
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Update OAuth App"
            onSubmit={async (v: Record<string, unknown>) => {
              try {
                const input: OAuthAppInput = {
                  name: str(v.name) || undefined,
                  description: str(v.description) || undefined,
                  scopes: splitList(str(v.scopes)),
                  redirectUris: splitList(str(v.redirectUris)),
                };
                await updateOAuthApp(id, input);
                await ok("OAuth app updated");
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Update the OAuth app. Empty scope/URI lists clear them. Write Protection must be OFF." />
      <Form.TextField id="name" title="Name" defaultValue={str(current.name)} />
      <Form.TextField id="description" title="Description" defaultValue={str(current.description)} />
      <Form.TextField id="scopes" title="Scopes (comma-separated)" defaultValue={list("scopes")} />
      <Form.TextField id="redirectUris" title="Redirect URIs (comma-separated)" defaultValue={list("redirectUris")} />
    </Form>
  );
}
