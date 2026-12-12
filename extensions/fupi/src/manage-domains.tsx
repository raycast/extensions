import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  openExtensionPreferences,
  useNavigation,
  popToRoot,
  showHUD,
} from "@raycast/api";
import {
  showFailureToast,
  useCachedPromise,
  useForm,
  usePromise,
} from "@raycast/utils";
import {
  addDomain,
  APP_URL,
  checkDomain,
  CustomDomain,
  Domain,
  findUrl,
  getDomain,
  listDomains,
  removeDomain,
  setDomainRoot,
} from "./api";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth, signOut, usesSignIn } from "./auth";

const STATUS: Record<string, { label: string; color: Color }> = {
  active: { label: "Active", color: Color.Green },
  pending: { label: "Setting Up", color: Color.Orange },
  blocked: { label: "Blocked", color: Color.Red },
};
const status = (s: string) =>
  STATUS[s] ?? { label: s, color: Color.SecondaryText };

/** What check_error means, in plain words. Cloudflare's own messages pass through. */
const CHECK_ERROR: Record<string, string> = {
  txt_missing: "The TXT record is not there yet.",
  hostname_missing: "The CNAME record is not there yet.",
  cloudflare_unavailable: "Could not reach Cloudflare. Try again shortly.",
  dns_unavailable: "Could not look up DNS. Try again shortly.",
};

const STAGE: Record<CustomDomain["stage"], string> = {
  dns: "Waiting for the DNS records",
  certificate: "Ownership proven, certificate being issued",
  active: "Serving links",
  blocked: "Blocked for abuse",
};

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString() : "Never";

function addAction(onAdded: () => void) {
  return (
    <Action.Push
      title="Add Custom Domain"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AddDomain onAdded={onAdded} />}
    />
  );
}

function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    listDomains,
    [],
    {
      onError: (e) => {
        showFailureToast(e, { title: "Could not load your domains" });
      },
    },
  );
  const system = (data ?? []).filter((d) => d.kind === "system");
  const custom = (data ?? []).filter((d) => d.kind === "custom");

  return (
    <List isLoading={isLoading} isShowingDetail={custom.length > 0}>
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load your domains"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Globe}
          title="No domains"
          actions={<ActionPanel>{addAction(revalidate)}</ActionPanel>}
        />
      )}
      <List.Section title="Fupi Domains">
        {system.map((d) => (
          <List.Item
            key={d.id}
            icon={Icon.Link}
            title={d.hostname}
            accessories={[{ tag: { value: "Included", color: Color.Blue } }]}
            detail={
              <List.Item.Detail markdown="Your plan's short domain. It is always ready to use." />
            }
            actions={
              <ActionPanel>
                {addAction(revalidate)}
                <Action.OpenInBrowser
                  title="Open Domains in Fupi"
                  url={`${APP_URL}/domains`}
                />
                <SignOutAction />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Custom Domains">
        {custom.map((d) => (
          <CustomDomainItem key={d.id} domain={d} onChange={revalidate} />
        ))}
      </List.Section>
    </List>
  );
}

function CustomDomainItem({
  domain,
  onChange,
}: {
  domain: Domain;
  onChange: () => void;
}) {
  const s = status(domain.status);
  const { data: full, isLoading, mutate } = usePromise(getDomain, [domain.id]);

  async function check() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Checking...",
    });
    try {
      const d: CustomDomain | undefined = await mutate(checkDomain(domain.id));
      if (d?.status === "active") {
        toast.style = Toast.Style.Success;
        toast.title = `${domain.hostname} is active`;
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Not ready yet";
        toast.message = d?.check_error
          ? (CHECK_ERROR[d.check_error] ?? d.check_error)
          : d
            ? STAGE[d.stage]
            : undefined;
      }
      onChange();
    } catch (e) {
      await showFailureToast(e, { title: "Could not check the domain" });
    }
  }

  async function remove() {
    const links = full?.active_links ?? 0;
    const sure = await confirmAlert({
      title: `Remove ${domain.hostname}?`,
      message: `It stops serving at once${links ? `, and its ${links} active link${links === 1 ? " is" : "s are"} turned off` : ""}. You can then delete the DNS records.`,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!sure) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Removing...",
    });
    try {
      const r = await removeDomain(domain.id);
      toast.style = Toast.Style.Success;
      toast.title = "Domain removed";
      toast.message = r.links_disabled
        ? `${r.links_disabled} links turned off`
        : undefined;
      onChange();
    } catch (e) {
      await showFailureToast(e, { title: "Could not remove the domain" });
    }
  }

  const records = full?.dns_records ?? [];
  const markdown = full
    ? [
        `## ${full.hostname}`,
        STAGE[full.stage] + ".",
        full.check_error
          ? `**Last check:** ${CHECK_ERROR[full.check_error] ?? full.check_error}`
          : "",
        records.length && full.status !== "active"
          ? "Add these records where you manage DNS for this domain, then check:"
          : "",
        ...records.map(
          (r) =>
            `**${r.type}** (${r.purpose === "route" ? "sends visitors to Fupi" : "proves ownership"})\n\n\`${r.name}\`\n\n\`${r.value}\``,
        ),
      ]
        .filter(Boolean)
        .join("\n\n")
    : "";

  return (
    <List.Item
      icon={{ source: Icon.Globe, tintColor: s.color }}
      title={domain.hostname}
      accessories={[{ tag: { value: s.label, color: s.color } }]}
      detail={
        <List.Item.Detail
          isLoading={isLoading}
          markdown={markdown}
          metadata={
            full ? (
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.TagList title="Status">
                  <List.Item.Detail.Metadata.TagList.Item
                    text={s.label}
                    color={s.color}
                  />
                </List.Item.Detail.Metadata.TagList>
                <List.Item.Detail.Metadata.Label
                  title="Active Links"
                  text={String(full.active_links)}
                />
                {full.root_url ? (
                  <List.Item.Detail.Metadata.Link
                    title="Root Goes To"
                    text={full.root_url}
                    target={full.root_url}
                  />
                ) : (
                  <List.Item.Detail.Metadata.Label
                    title="Root Goes To"
                    text="Not-found page"
                  />
                )}
                <List.Item.Detail.Metadata.Label
                  title="Last Checked"
                  text={when(full.checked_at)}
                />
                <List.Item.Detail.Metadata.Label
                  title="Verified"
                  text={when(full.verified_at)}
                />
              </List.Item.Detail.Metadata>
            ) : undefined
          }
        />
      }
      actions={
        <ActionPanel>
          {domain.status !== "blocked" ? (
            <ActionPanel.Section>
              <Action
                title="Check Now"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={check}
              />
              <Action.Push
                title="Set Root Address"
                icon={Icon.House}
                target={
                  <SetRoot
                    domain={full ?? null}
                    hostname={domain.hostname}
                    id={domain.id}
                    onSaved={(d) => {
                      mutate(Promise.resolve(d));
                      onChange();
                    }}
                  />
                }
              />
            </ActionPanel.Section>
          ) : null}
          {records.length ? (
            <ActionPanel.Section title="DNS Records">
              {records.map((r) => (
                <ActionPanel.Submenu
                  key={`${r.type}-${r.name}`}
                  title={`Copy ${r.type} Record`}
                  icon={Icon.Clipboard}
                >
                  <Action.CopyToClipboard title="Copy Name" content={r.name} />
                  <Action.CopyToClipboard
                    title="Copy Value"
                    content={r.value}
                  />
                </ActionPanel.Submenu>
              ))}
            </ActionPanel.Section>
          ) : null}
          <ActionPanel.Section>
            {addAction(onChange)}
            <Action.OpenInBrowser
              title="Open Domains in Fupi"
              url={`${APP_URL}/domains`}
            />
            <SignOutAction />
            {domain.status !== "blocked" ? (
              <Action
                title="Remove Domain"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={remove}
              />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function AddDomain({ onAdded }: { onAdded: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ hostname: string }>({
    async onSubmit({ hostname }) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Adding...",
      });
      try {
        await addDomain(hostname.trim().toLowerCase());
        toast.style = Toast.Style.Success;
        toast.title = "Domain added";
        toast.message = "Add the DNS records it shows, then check.";
        onAdded();
        pop();
      } catch (e) {
        await showFailureToast(e, { title: "Could not add the domain" });
      }
    },
    validation: {
      hostname: (v) =>
        v && /^[a-z0-9-]+(\.[a-z0-9-]+){2,}$/i.test(v.trim())
          ? undefined
          : "Enter a subdomain you own, like go.example.com",
    },
  });

  return (
    <Form
      navigationTitle="Add Custom Domain"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Domain"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Custom domains are part of the paid plan. Use a subdomain you own, like go.example.com. Bare domains are not supported." />
      <Form.TextField
        title="Hostname"
        placeholder="go.example.com"
        {...itemProps.hostname}
      />
    </Form>
  );
}

function SetRoot({
  domain,
  hostname,
  id,
  onSaved,
}: {
  domain: CustomDomain | null;
  hostname: string;
  id: string;
  onSaved: (d: CustomDomain) => void;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ url: string }>({
    initialValues: { url: domain?.root_url ?? "" },
    async onSubmit({ url }) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Saving...",
      });
      try {
        const d = await setDomainRoot(id, url.trim() || null);
        toast.style = Toast.Style.Success;
        toast.title = "Root address saved";
        onSaved(d);
        pop();
      } catch (e) {
        await showFailureToast(e, { title: "Could not save the root address" });
      }
    },
    validation: {
      url: (v) =>
        !v?.trim() || findUrl(v) === v.trim()
          ? undefined
          : "Enter a full http or https address, or leave it blank",
    },
  });

  return (
    <Form
      navigationTitle={`Root of ${hostname}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Root Address"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`Where ${hostname}/ (with nothing after the slash) sends people. Leave it blank to show a plain not-found page.`}
      />
      <Form.TextField
        title="Address"
        placeholder="https://example.com"
        {...itemProps.url}
      />
    </Form>
  );
}

export default withAccessToken(fupiAuth)(Command);

function SignOutAction() {
  if (!usesSignIn()) return null;
  return (
    <Action
      title="Sign out of Fupi"
      icon={Icon.Logout}
      onAction={async () => {
        await signOut();
        await showHUD("Signed out of Fupi");
        await popToRoot();
      }}
    />
  );
}
