import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  getPreferenceValues,
  Icon,
  List,
  Keyboard,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import type { PassboltClient } from "./lib/passbolt";
import type { Resource } from "./types";
import { passkeyInfo, matchesPasskeyDomain, externalPasskeyWebsite, vaultUrl, PASSKEY_GUIDE } from "./utils/passkeys";

interface Props {
  item: Resource;
  client: PassboltClient;
  refresh: () => void;
}

export function PasskeyHelp() {
  return (
    <>
      <Action.Push
        title="Add a Website Passkey"
        target={<PasskeySetup />}
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
      />
      <Action.OpenInBrowser title="How to Create and Use Passkeys" icon={Icon.QuestionMark} url={PASSKEY_GUIDE} />
    </>
  );
}

function PasskeySetup() {
  const vault = vaultUrl(getPreferenceValues<Preferences>().passboltUrl);
  function setupWebsite(website?: string) {
    const input = website?.trim();
    if (!input) return;
    const site = externalPasskeyWebsite(input.includes("://") ? input : `https://${input}`, vault);
    return site && passkeyInfo({ rp_id: site.hostname }).domain ? site : undefined;
  }

  const { handleSubmit, itemProps, setValidationError } = useForm<{ website: string }>({
    initialValues: { website: "" },
    validation: {
      website: (value) =>
        setupWebsite(value) ? undefined : "Enter the HTTPS address of a website other than your Passbolt instance.",
    },
    async onSubmit({ website }) {
      const site = setupWebsite(website);
      if (!site) return false;
      try {
        await open(site.href);
      } catch {
        setValidationError("website", "Could not open this website. Check the URL and your default browser.");
        return false;
      }
    },
  });
  return (
    <Form
      navigationTitle="Add a Website Passkey"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open Website" icon={Icon.Globe} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Open Passbolt Guide" icon={Icon.QuestionMark} url={PASSKEY_GUIDE} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.website} title="Website" placeholder="https://example.com" />
      <Form.Description
        title="1. Sign in"
        text="Sign in to the Passbolt browser extension and the website where you want a passkey."
      />
      <Form.Description
        title="2. Add a passkey"
        text="In the website’s security settings, choose Add passkey. Check the domain and username, then save in Passbolt."
      />
      <Form.Description
        title="3. Refresh"
        text="Return to Manage Passkeys and refresh the vault to see the new passkey."
      />
    </Form>
  );
}

export function PasskeyListItem(props: Props) {
  const { item } = props;
  const domain = item.passkey?.domain;
  return (
    <List.Item
      id={item.id}
      title={item.name || domain || "Passkey"}
      subtitle={item.username}
      icon={{ source: Icon.Fingerprint, tintColor: Color.Blue }}
      accessories={[
        ...(item.favorite ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }] : []),
        ...(item.metadata_error ? [{ icon: Icon.ExclamationMark, tooltip: item.metadata_error }] : []),
        ...(domain ? [{ text: domain }] : []),
        { tag: "Passkey" },
      ]}
      actions={<PasskeyActions {...props} />}
    />
  );
}

function PasskeyActions(props: Props & { detail?: boolean }) {
  const { item, client, refresh, detail } = props;
  const vault = vaultUrl(getPreferenceValues<Preferences>().passboltUrl);
  const permalink = vault
    ? `${vault.href.replace(/\/$/, "")}/app/passwords/view/${encodeURIComponent(item.id)}`
    : undefined;
  const domain = item.passkey?.domain;
  const sites = (item.uris ?? [])
    .map((uri) => externalPasskeyWebsite(uri, vault))
    .filter((url): url is URL => !!url && matchesPasskeyDomain(domain, url));
  const { pop } = useNavigation();
  function afterChange() {
    if (detail) pop();
    refresh();
  }
  const favoritePending = useRef(false);
  async function favorite() {
    if (favoritePending.current) return;
    favoritePending.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating favorite…" });
    try {
      await client.toggleFavorite(item);
      toast.style = Toast.Style.Success;
      toast.title = item.favorite ? "Removed from favorites" : "Added to favorites";
      afterChange();
    } catch {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not update favorite";
      toast.message = "Refresh or manage it in Passbolt.";
    } finally {
      favoritePending.current = false;
    }
  }
  return (
    <ActionPanel>
      <ActionPanel.Section title={domain || "Passkey"}>
        {!detail && (
          <Action.Push
            title="Show Passkey Details"
            icon={Icon.Fingerprint}
            target={<PasskeyDetail {...props} />}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
          />
        )}
        {sites.map((site, index) => (
          <Action.OpenInBrowser
            key={index}
            title={`Open ${site.host} for Sign-In`}
            url={site.href}
            icon={Icon.Globe}
            shortcut={index === 0 ? Keyboard.Shortcut.Common.Open : undefined}
          />
        ))}
        {permalink && <Action.OpenInBrowser title="Manage in Passbolt" icon={Icon.Lock} url={permalink} />}
        {item.canEditPasskey && (
          <Action.Push
            title="Edit Passkey Details"
            icon={Icon.Pencil}
            target={<EditPasskey {...props} refresh={afterChange} />}
            shortcut={Keyboard.Shortcut.Common.Edit}
          />
        )}
        <Action
          title={item.favorite ? "Remove from Favorites" : "Add to Favorites"}
          icon={Icon.Star}
          onAction={favorite}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        {item.username && (
          <Action.CopyToClipboard
            title="Copy Username"
            content={item.username}
            icon={Icon.Person}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "c" },
              Windows: { modifiers: ["ctrl", "shift"], key: "c" },
            }}
          />
        )}
        {sites.map((site, index) => (
          <Action.CopyToClipboard
            key={index}
            title={`Copy URI for ${site.host}`}
            content={site.href}
            icon={Icon.Link}
          />
        ))}
        {permalink && <Action.CopyToClipboard title="Copy Permalink" content={permalink} icon={Icon.Link} />}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh Vault"
          onAction={afterChange}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
        />
        <PasskeyHelp />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function PasskeyDetail(props: Props) {
  const { item } = props;
  const { domain, prfSupport } = item.passkey ?? {};
  const vault = vaultUrl(getPreferenceValues<Preferences>().passboltUrl);
  return (
    <Detail
      navigationTitle={item.name || domain || "Passkey"}
      markdown={
        item.metadata_error
          ? "## Passkey unavailable\n\nOpen this entry in Passbolt to check its metadata."
          : `## Sign in with Passbolt

Start passkey sign-in on the website, then choose this account in the Passbolt browser extension.

## Manage access

Choose **Manage in Passbolt** to share, move, tag or delete this passkey. Anyone with read access can sign in.

Before deleting a passkey, check whether you need it to recover encrypted data. To revoke it, remove it in the website’s security settings as well.`
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Username" text={item.username || "—"} />
          <Detail.Metadata.Label title="Domain" text={domain || "—"} />
          <Detail.Metadata.Label
            title="PRF Support"
            text={prfSupport === undefined ? "Unknown" : prfSupport ? "Enabled" : "Disabled"}
          />
          {item.uris?.map((uri, index) => {
            const matches = matchesPasskeyDomain(domain, externalPasskeyWebsite(uri, vault));
            return (
              <Detail.Metadata.Label
                key={index}
                title={matches ? "URI" : "Unsafe or Mismatched URI"}
                text={uri}
                icon={matches ? Icon.Globe : { source: Icon.ExclamationMark, tintColor: Color.Orange }}
              />
            );
          })}
          <Detail.Metadata.Separator />
          {item.description && <Detail.Metadata.Label title="Description" text={item.description} />}
          {item.tags?.length ? (
            <Detail.Metadata.Label title="Tags" text={item.tags.map((tag) => tag.slug).join(", ")} />
          ) : null}
          <Detail.Metadata.Label
            title="Access"
            text={
              item.permission?.type === 15
                ? "Owner"
                : item.permission?.type === 7
                  ? "Can edit"
                  : item.permission?.type === 1
                    ? "Read only"
                    : "Unknown"
            }
          />
          <Detail.Metadata.Label title="Created" text={new Date(item.created).toLocaleDateString()} />
          <Detail.Metadata.Label title="Modified" text={new Date(item.modified).toLocaleDateString()} />
        </Detail.Metadata>
      }
      actions={<PasskeyActions {...props} detail />}
    />
  );
}

function EditPasskey({ item, client, refresh }: Props) {
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const { pop } = useNavigation();
  async function save(values: { name: string; description: string; uris: string }) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await client.updatePasskey(item, {
        ...values,
        uris: values.uris
          .split("\n")
          .map((uri) => uri.trim())
          .filter(Boolean),
      });
      pop();
      refresh();
      await showToast({ style: Toast.Style.Success, title: "Passkey updated" });
    } catch (error) {
      // Report Error includes its first argument in a public issue draft.
      // Keep diagnostic details such as local key paths in the toast only.
      await showFailureToast("Passbolt passkey update failed", {
        title: "Could not update passkey",
        message: error instanceof Error ? error.message : "Check this entry in Passbolt.",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <Form
      navigationTitle="Edit Passkey Details"
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Changes" icon={Icon.Check} onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.Description title="Domain" text={item.passkey?.domain ?? ""} />
      <Form.Description title="Username" text={item.username || "—"} />
      <Form.TextField id="name" title="Name" placeholder="Personal account" defaultValue={item.name ?? ""} />
      <Form.TextArea
        id="uris"
        title="Website URLs"
        defaultValue={item.uris?.join("\n")}
        placeholder="One HTTPS URL per line, within the passkey domain"
      />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Notes about this passkey"
        defaultValue={item.description}
      />
      <Form.Description text="Changes are visible to everyone with access. Editing URLs cannot change which domain accepts this passkey." />
    </Form>
  );
}
