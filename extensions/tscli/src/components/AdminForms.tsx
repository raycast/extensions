import { Action, ActionPanel, Form, Toast, popToRoot, showToast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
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
import { abortSubmit, failureText } from "./DeviceForms";

/**
 * M3 batch-B write forms (N6/N8/N9/N10/N11). Pushed via Action.Push (onAction-
 * returned JSX renders nothing — Raycast gotcha). Write Protection is enforced in
 * the adapter (assertWritable), never here; destructive deletes use confirmAlert
 * in the calling command. Batch-B write scopes must be granted for these to reach
 * the API successfully. Required-value rules live in `useForm` validators so they
 * render on the field while editing; every failure path returns `false` from submit
 * to keep the form open instead of closing it behind a toast.
 */
async function ok(title: string, detail?: string): Promise<void> {
  await showToast({ style: Toast.Style.Success, title, message: detail });
}
async function fail(e: unknown): Promise<void> {
  // Standard failure toast keeps the platform error actions (Copy Error / Report) reachable.
  await showFailureToast(e, { title: "Write failed" });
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

type PolicyValues = { body: string };

/**
 * N8 policy whole-file replace. FR-B5: the pre-edit text is archived first, and the archive is
 * the only rollback path — `savePolicyBackup` throws on storage failure, so a failed archive
 * aborts the submit before `setPolicy` is ever spawned.
 */
export function PolicyEditForm({ current, onSaved }: { current: string; onSaved: () => void }) {
  const { handleSubmit, itemProps } = useForm<PolicyValues>({
    initialValues: { body: current },
    validation: { body: (value) => (value?.trim() ? undefined : "policy body must not be empty") },
    onSubmit: async (v) => {
      const body = (v.body ?? "").trim();
      try {
        await savePolicyBackup(current);
      } catch (e) {
        return await abortSubmit(
          "Policy replace aborted",
          `Could not archive the current policy (${failureText(e)}) — the tailnet was left untouched.`,
        );
      }
      try {
        await setPolicy(body);
        await ok("Policy replaced", "Previous version archived — restore from the Policy view");
        onSaved();
        popToRoot();
      } catch (e) {
        await fail(e);
        return false;
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Replace Policy" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Whole-file replace. The current policy is archived automatically before applying; if the archive fails, nothing is written. A bad ACL can lock devices/users out of the tailnet — review carefully. Write Protection must be OFF." />
      <Form.TextArea title="Policy (HuJSON / JSON)" {...itemProps.body} placeholder="{ acls: [ … ] }" />
    </Form>
  );
}

/** N9 tailnet settings (partial update). Fields absent from `current` are NOT sent,
 * so an unloaded settings object can never silently zero every toggle. No per-field
 * required rules: "nothing loaded" is a form-level precondition, reported as a toast. */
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
                if (has("usersRoleAllowedToJoinExternalTailnets"))
                  input.usersRoleAllowedToJoin = str(v.usersRoleJoin) || undefined;
                if (has("devicesKeyDurationDays")) {
                  const kd = parseInt(str(v.keyDuration), 10);
                  if (!Number.isNaN(kd)) input.devicesKeyDurationDays = kd;
                }
                if (Object.keys(input).length === 0)
                  throw new Error("no settings loaded to edit (check feature_settings:read)");
                await setSettings(input);
                await ok("Settings saved");
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
                return false; // keep the form open with the toast visible
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Tailnet-wide settings (partial update — only loaded fields are sent). Write Protection must be OFF. Network-flow logging is a paid feature and not exposed here." />
      <Form.Checkbox id="devicesApproval" label="Require device approval" defaultValue={bool("devicesApprovalOn")} />
      <Form.Checkbox
        id="devicesAutoUpdates"
        label="Enable device auto-updates"
        defaultValue={bool("devicesAutoUpdatesOn")}
      />
      <Form.Checkbox id="usersApproval" label="Require user approval" defaultValue={bool("usersApprovalOn")} />
      <Form.Checkbox
        id="postureIdentityCollection"
        label="Collect posture identity"
        defaultValue={bool("postureIdentityCollectionOn")}
      />
      <Form.Checkbox id="regionalRouting" label="Enable regional routing" defaultValue={bool("regionalRoutingOn")} />
      <Form.TextField
        id="keyDuration"
        title="Device key expiry (days, 1–180)"
        placeholder="90"
        defaultValue={current.devicesKeyDurationDays != null ? String(current.devicesKeyDurationDays) : ""}
      />
      <Form.Dropdown
        id="routeSelection"
        title="Route selection"
        defaultValue={str(current.routeSelection) || "active-passive-failover"}
      >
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

type ContactValues = { type: string; email: string; resend: boolean };

/** N9 contact email update / verification resend. */
export function ContactEditForm({ onSaved }: { onSaved: () => void }) {
  const { handleSubmit, itemProps, setValue, setValidationError } = useForm<ContactValues>({
    initialValues: { type: "primary", email: "", resend: false },
    // "email OR resend" spans two fields, which a single-field useForm validator cannot express, so it
    // runs at submit — still before the write is spawned, and it lands on the email field (the resend
    // checkbox clears it again).
    onSubmit: async (v) => {
      const type = str(v.type) || "primary";
      const email = str(v.email);
      const resend = !!v.resend;
      if (!email && !resend) {
        const message = "provide a new email or check “resend verification”";
        setValidationError("email", message);
        return await abortSubmit("Contact update stopped", message);
      }
      try {
        await setContact({ type, email: email || undefined, resend });
        await ok("Contact updated", `${type}${resend ? " · verification resent" : ""}`);
        onSaved();
        popToRoot();
      } catch (e) {
        await fail(e);
        return false;
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Contact" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Update a contact email or resend its verification email. Write Protection must be OFF." />
      <Form.Dropdown title="Contact type" {...itemProps.type}>
        <Form.Dropdown.Item value="primary" title="primary (account)" />
        <Form.Dropdown.Item value="billing" title="billing" />
        <Form.Dropdown.Item value="security" title="security" />
      </Form.Dropdown>
      <Form.TextField title="New email (empty = only resend)" placeholder="name@example.com" {...itemProps.email} />
      <Form.Checkbox
        label="Resend verification email"
        {...itemProps.resend}
        onChange={(checked) => {
          setValue("resend", checked);
          if (checked) setValidationError("email", undefined); // the requirement is now satisfied
        }}
      />
    </Form>
  );
}

type WebhookCreateValues = { url: string; provider: string; subscriptions: string };

/** N10 create webhook. */
export function WebhookCreateForm({ onSaved }: { onSaved: () => void }) {
  const { handleSubmit, itemProps } = useForm<WebhookCreateValues>({
    initialValues: { url: "", provider: "generic", subscriptions: "" },
    validation: { url: (value) => (str(value) ? undefined : "endpoint URL is required") },
    onSubmit: async (v) => {
      const url = str(v.url);
      try {
        await createWebhook({
          url,
          provider: str(v.provider) || "generic",
          subscriptions: splitList(str(v.subscriptions)),
        });
        await ok("Webhook created", url);
        onSaved();
        popToRoot();
      } catch (e) {
        await fail(e);
        return false;
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Webhook" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Create a tailnet webhook. Write Protection must be OFF (webhooks write scope)." />
      <Form.TextField title="Endpoint URL (required)" placeholder="https://example.com/hook" {...itemProps.url} />
      <Form.Dropdown title="Provider" {...itemProps.provider}>
        <Form.Dropdown.Item value="generic" title="generic" />
        <Form.Dropdown.Item value="slack" title="slack" />
        <Form.Dropdown.Item value="mattermost" title="mattermost" />
        <Form.Dropdown.Item value="googlechat" title="googlechat" />
        <Form.Dropdown.Item value="discord" title="discord" />
      </Form.Dropdown>
      <Form.TextField
        title="Event subscriptions (comma-separated)"
        placeholder="nodeCreated, nodeDeleted"
        {...itemProps.subscriptions}
      />
    </Form>
  );
}

type WebhookEditValues = { subscriptions: string; rotate: boolean };

/** N10 update webhook subscriptions / rotate secret. */
export function WebhookEditForm({ id, current, onSaved }: { id: string; current: ApiRecord; onSaved: () => void }) {
  const subs = Array.isArray(current.subscriptions) ? (current.subscriptions as unknown[]).map(String).join(", ") : "";

  const { handleSubmit, itemProps, setValue, setValidationError } = useForm<WebhookEditValues>({
    initialValues: { subscriptions: subs, rotate: false },
    // "subscriptions OR rotate" spans two fields, so it is checked at submit instead of in a
    // single-field validator — still before the write, still reported on the subscriptions field
    // (the rotate checkbox clears it again).
    onSubmit: async (v) => {
      const subscriptions = splitList(str(v.subscriptions));
      const rotate = !!v.rotate;
      if (subscriptions.length === 0 && !rotate) {
        const message = "set subscriptions or check “rotate secret”";
        setValidationError("subscriptions", message);
        return await abortSubmit("Webhook update stopped", message);
      }
      try {
        await updateWebhook({ id, subscriptions, rotate });
        await ok("Webhook updated", rotate ? "secret rotated" : `${subscriptions.length} subscription(s)`);
        onSaved();
        popToRoot();
      } catch (e) {
        await fail(e);
        return false;
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Update Webhook" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Update subscriptions and/or rotate the webhook secret. Write Protection must be OFF." />
      <Form.TextField
        title="Event subscriptions (comma-separated)"
        {...itemProps.subscriptions}
        placeholder="nodeApproved, nodeDeleted"
      />
      <Form.Checkbox
        label="Rotate webhook secret"
        {...itemProps.rotate}
        onChange={(checked) => {
          setValue("rotate", checked);
          if (checked) setValidationError("subscriptions", undefined); // the requirement is now satisfied
        }}
      />
    </Form>
  );
}

type OAuthAppCreateValues = { name: string; description: string; scopes: string; redirectUris: string };

/** N11 create OAuth app. */
export function OAuthAppCreateForm({ onSaved }: { onSaved: () => void }) {
  const { handleSubmit, itemProps } = useForm<OAuthAppCreateValues>({
    initialValues: { name: "", description: "", scopes: "", redirectUris: "" },
    validation: { name: (value) => (str(value) ? undefined : "name is required") },
    onSubmit: async (v) => {
      const name = str(v.name);
      const input: OAuthAppInput = {
        name,
        description: str(v.description) || undefined,
        scopes: splitList(str(v.scopes)),
        redirectUris: splitList(str(v.redirectUris)),
      };
      try {
        await createOAuthApp(input);
        await ok("OAuth app created", name);
        onSaved();
        popToRoot();
      } catch (e) {
        await fail(e);
        return false;
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create OAuth App" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Create a tailnet OAuth app. Write Protection must be OFF (oauth_apps write scope)." />
      <Form.TextField title="Name (required)" placeholder="my-app" {...itemProps.name} />
      <Form.TextField title="Description" {...itemProps.description} placeholder="What this webhook notifies" />
      <Form.TextField
        title="Scopes (comma-separated)"
        placeholder="devices:core:read, dns:read"
        {...itemProps.scopes}
      />
      <Form.TextField
        title="Redirect URIs (comma-separated)"
        placeholder="https://example.com/callback"
        {...itemProps.redirectUris}
      />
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
              const input: OAuthAppInput = {
                name: str(v.name) || undefined,
                description: str(v.description) || undefined,
                scopes: splitList(str(v.scopes)),
                redirectUris: splitList(str(v.redirectUris)),
              };
              try {
                await updateOAuthApp(id, input);
                await ok("OAuth app updated");
                onSaved();
                popToRoot();
              } catch (e) {
                await fail(e);
                return false; // keep the form open with the toast visible
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Update the OAuth app. Empty scope/URI lists clear them. Write Protection must be OFF." />
      <Form.TextField id="name" title="Name" defaultValue={str(current.name)} placeholder="My Integration" />
      <Form.TextField
        id="description"
        title="Description"
        defaultValue={str(current.description)}
        placeholder="What this app is used for"
      />
      <Form.TextField
        id="scopes"
        title="Scopes (comma-separated)"
        defaultValue={list("scopes")}
        placeholder="devices:read, keys:read"
      />
      <Form.TextField
        id="redirectUris"
        title="Redirect URIs (comma-separated)"
        defaultValue={list("redirectUris")}
        placeholder="https://example.com/callback"
      />
    </Form>
  );
}
