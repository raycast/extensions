import { Action, ActionPanel, Clipboard, Form, Icon, Keyboard, List, popToRoot, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  API_KEY_URL,
  composeAddress,
  createAlias,
  DASHBOARD_URL,
  describeError,
  getOverview,
  INSTALL_COMMAND,
  LOGIN_COMMAND,
  REPO_URL,
  validateLocalPart,
} from "./lib/cli.ts";
import { showCliError } from "./lib/feedback.ts";

export default function Command() {
  const {
    data: overview,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async () => {
      const result = await getOverview();
      return result.data;
    },
    [],
    {
      onError: (err) => {
        void showCliError(err);
      },
    },
  );

  const verifiedDomains = useMemo(() => (overview?.domains ?? []).filter((item) => item.mx_verified), [overview]);
  const selectableDomains = verifiedDomains.length > 0 ? verifiedDomains : (overview?.domains ?? []);
  const verifiedMailboxes = useMemo(() => (overview?.mailboxes ?? []).filter((item) => item.verified), [overview]);

  const [domain, setDomain] = useState("");
  const [prefix, setPrefix] = useState("");
  const [note, setNote] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [mailboxes, setMailboxes] = useState<string[]>([]);
  const hasInitializedMailboxesRef = useRef(false);
  const [prefixError, setPrefixError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!domain && selectableDomains.length > 0) {
      setDomain(selectableDomains[0].domain);
    }
  }, [domain, selectableDomains]);

  useEffect(() => {
    if (hasInitializedMailboxesRef.current || verifiedMailboxes.length === 0) {
      return;
    }
    hasInitializedMailboxesRef.current = true;
    const defaultMailbox = verifiedMailboxes.find((item) => item.default);
    if (defaultMailbox) {
      setMailboxes([defaultMailbox.address]);
    }
  }, [verifiedMailboxes]);

  async function handleSubmit() {
    if (!domain) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No domain selected",
        message: "Add and verify a custom domain on the SimpleLogin website first.",
      });
      return;
    }
    const validationError = validateLocalPart(prefix);
    if (validationError) {
      setPrefixError(validationError);
      return;
    }
    const address = composeAddress(prefix, domain);
    setSubmitting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Creating ${address}...` });
    try {
      const { data } = await createAlias({
        address,
        note,
        name: displayName,
        mailboxes: mailboxes.length > 0 ? mailboxes : undefined,
      });
      await Clipboard.copy(data.alias.address);
      toast.style = Toast.Style.Success;
      toast.title = `Created & copied ${data.alias.address}`;
      toast.message = `Forwards to ${data.alias.forwards_to.join(", ")}`;
      await popToRoot();
    } catch (err) {
      await toast.hide();
      await showCliError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (error) {
    const info = describeError(error);
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={info.title}
          description={info.message}
          actions={
            <ActionPanel>
              {info.kind === "not_installed" && (
                <>
                  <Action.CopyToClipboard title="Copy Install Command" content={INSTALL_COMMAND} />
                  <Action.OpenInBrowser title="Open Setup Guide" url={REPO_URL} />
                </>
              )}
              {info.kind === "auth" && (
                <>
                  <Action.CopyToClipboard title="Copy Login Command" content={LOGIN_COMMAND} />
                  <Action.OpenInBrowser title="Open SimpleLogin API Keys" url={API_KEY_URL} />
                </>
              )}
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (!isLoading && selectableDomains.length === 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Globe}
          title="No Custom Domains Ready"
          description="Add and verify a custom domain on the SimpleLogin website before creating aliases here."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open SimpleLogin Dashboard" url={DASHBOARD_URL} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const preview = prefix.trim() && domain ? composeAddress(prefix, domain) : domain ? `prefix@${domain}` : "";

  return (
    <Form
      isLoading={isLoading || submitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Alias" icon={Icon.Plus} onSubmit={handleSubmit} />
          <Action
            title="Reload Domains and Mailboxes"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          <Action.OpenInBrowser title="Open SimpleLogin Dashboard" url={DASHBOARD_URL} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="domain" title="Domain" value={domain} onChange={setDomain}>
        {selectableDomains.map((item) => (
          <Form.Dropdown.Item
            key={item.domain}
            value={item.domain}
            title={item.domain}
            icon={item.mx_verified ? Icon.Globe : Icon.ExclamationMark}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="prefix"
        title="Prefix"
        placeholder="shop"
        value={prefix}
        error={prefixError}
        onChange={(value) => {
          setPrefix(value);
          if (prefixError) setPrefixError(undefined);
        }}
        info={preview ? `Will create ${preview}` : "Letters, digits, dots, dashes, and underscores (up to 40 chars)."}
      />
      <Form.TextField
        id="note"
        title="Note"
        placeholder="Optional note, e.g. online store account"
        value={note}
        onChange={setNote}
      />
      <Form.TextField
        id="displayName"
        title="Display Name"
        placeholder="Optional sender name"
        value={displayName}
        onChange={setDisplayName}
      />
      <Form.TagPicker
        id="mailboxes"
        title="Mailboxes"
        value={mailboxes}
        onChange={(value) => {
          hasInitializedMailboxesRef.current = true;
          setMailboxes(value);
        }}
        info="Leave empty to use your account's default mailbox."
      >
        {verifiedMailboxes.map((mailbox) => (
          <Form.TagPicker.Item
            key={mailbox.address}
            value={mailbox.address}
            title={mailbox.default ? `${mailbox.address} (default)` : mailbox.address}
            icon={Icon.Envelope}
          />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
