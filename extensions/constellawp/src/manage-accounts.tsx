import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  addAccount,
  deleteAccount,
  getDefaultAccountId,
  loadAccounts,
  pickDefaultAccount,
  refreshAccount,
  replaceAccountToken,
  setDefaultAccountId,
  type Account,
} from "./accounts";
import { preferenceToken, withConstellaWP } from "./auth";
import { showErrorToast } from "./errors";
import { InvalidTokenError, hostFromToken, regionLabel } from "./host";
import { newTokenUrl } from "./components/NoAccount";
import { Shortcuts } from "./shortcuts";
import { apiTokensUrl } from "./urls";

const TOKEN_HELP =
  'Create a token in ConstellaWP under Settings > API tokens: "Read and maintenance" to run backups and updates, "Read only" to look. It looks like 12|cwp_ca_…, and says which region it belongs to (ca for Canada), so accounts of different regions can be added side by side.';

/** What the API Tokens page calls each preset. */
const PRESET_LABELS: Record<string, { value: string; color: Color }> = {
  maintenance: { value: "Read and Maintenance", color: Color.Blue },
  read: { value: "Read Only", color: Color.SecondaryText },
  local: { value: "ConstellaWP for Local", color: Color.SecondaryText },
  custom: { value: "Custom Access", color: Color.SecondaryText },
};

/** Where a token will be sent, or why it can't be used. */
function hostPreview(token: string): { host?: string; error?: string } {
  if (token.trim() === "") return {};
  try {
    return { host: hostFromToken(token) };
  } catch (error) {
    if (error instanceof InvalidTokenError) return { error: error.message };
    throw error;
  }
}

interface TokenValues {
  token: string;
}

function TokenForm({ account, onSaved }: { account?: Account; onSaved: () => void }) {
  const { pop } = useNavigation();
  const [isSaving, setIsSaving] = useState(false);
  const { handleSubmit, itemProps, values } = useForm<TokenValues>({
    initialValues: { token: "" },
    validation: {
      token: (value) => (!value || value.trim() === "" ? "Paste an API token." : hostPreview(value).error),
    },
    onSubmit: async ({ token }) => {
      setIsSaving(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Checking token…" });
      try {
        const saved = account ? await replaceAccountToken(account.id, token) : await addAccount(token);
        toast.style = Toast.Style.Success;
        toast.title = account ? "Token replaced" : "Account added";
        toast.message = saved.name;
        onSaved();
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = account ? "Couldn't replace the token" : "Couldn't add the account";
        toast.message = error instanceof Error ? error.message : String(error);
        setIsSaving(false);
      }
    },
  });
  const preview = hostPreview(values.token ?? "");

  return (
    <Form
      isLoading={isSaving}
      navigationTitle={account ? `Replace Token of ${account.name}` : "Add Account"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={account ? "Check and Replace Token" : "Check and Add Account"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          <Action.OpenInBrowser title="Create API Token" url={account ? apiTokensUrl(account) : newTokenUrl()} />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          account
            ? `The new token is checked with ConstellaWP before it replaces the one of ${account.name}.`
            : "The token is checked with ConstellaWP, which also gives the account its name."
        }
      />
      <Form.PasswordField title="API Token" placeholder="12|cwp_…" info={TOKEN_HELP} {...itemProps.token} />
      {preview.host && <Form.Description title="Connects To" text={whereLabel(preview.host)} />}
    </Form>
  );
}

function hostname(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

/** "Canada · ca.constellawp.com", or the host alone when it isn't a region's. */
function whereLabel(origin: string): string {
  const region = regionLabel(origin);
  const host = hostname(origin);
  return region === host ? host : `${region} · ${host}`;
}

function statusAccessories(account: Account, isDefault: boolean): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (account.problem) items.push({ tag: { value: "Invalid Token", color: Color.Red }, tooltip: account.problem });
  else if (account.needsReconnect)
    items.push({ tag: { value: "Needs New Token", color: Color.Red }, tooltip: "ConstellaWP refused this token." });
  if (account.userName) {
    items.push({
      icon: Icon.Person,
      text: account.userName,
      tooltip: [account.userEmail, account.role].filter(Boolean).join(" · "),
    });
  }
  const preset = account.tokenPreset ? PRESET_LABELS[account.tokenPreset] : undefined;
  if (preset) items.push({ tag: preset, tooltip: "Access of this token" });
  if (account.source === "preferences") items.push({ tag: "Preferences", tooltip: "API Token preference" });
  if (isDefault) items.push({ tag: { value: "Default", color: Color.Green } });
  return items;
}

function ManageAccounts() {
  const token = preferenceToken();
  const { data, isLoading, error, revalidate } = usePromise(
    async (preference: string | undefined) => ({
      accounts: await loadAccounts(preference),
      defaultId: await getDefaultAccountId(),
    }),
    [token],
  );

  const accounts = data?.accounts ?? [];
  const defaultAccount = pickDefaultAccount(accounts, data?.defaultId);

  // The preference account gets its name from /me the first time it is seen.
  const asked = useRef(false);
  useEffect(() => {
    const unchecked = accounts.find((account) => account.source === "preferences" && !account.checkedAt);
    if (!unchecked || unchecked.problem || asked.current) return;
    asked.current = true;
    refreshAccount(unchecked)
      .catch(() => undefined)
      .finally(() => revalidate());
  }, [accounts, revalidate]);

  async function refresh(account: Account) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking account…" });
    try {
      const fresh = await refreshAccount(account);
      toast.style = Toast.Style.Success;
      toast.title = "Account checked";
      toast.message = fresh.name;
    } catch (error) {
      await toast.hide();
      await showErrorToast(error, account, "Couldn't check the account");
    }
    revalidate();
  }

  async function makeDefault(account: Account) {
    try {
      await setDefaultAccountId(account.id);
      await showToast({ style: Toast.Style.Success, title: "Default account", message: account.name });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't set the default account" });
    }
    revalidate();
  }

  async function remove(account: Account) {
    const confirmed = await confirmAlert({
      title: `Remove ${account.name}?`,
      message: "The token is deleted from Raycast. It stays valid in ConstellaWP until you revoke it there.",
      primaryAction: { title: "Remove Account", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await deleteAccount(account.id);
      await showToast({ style: Toast.Style.Success, title: "Account removed", message: account.name });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't remove the account" });
    }
    revalidate();
  }

  const addAction = (
    <Action.Push
      title="Add Account"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<TokenForm onSaved={revalidate} />}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search accounts…">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Person}
        title={error ? "Couldn't Load Accounts" : "No Accounts"}
        description={
          error
            ? error.message
            : `Paste an API token in the extension preferences, or add an account here. ${TOKEN_HELP}`
        }
        actions={
          <ActionPanel>
            {error && (
              <Action
                title="Reload Accounts"
                icon={Icon.ArrowClockwise}
                shortcut={Shortcuts.Reload}
                onAction={revalidate}
              />
            )}
            {addAction}
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
      {accounts.length > 0 && (
        <List.Section title="Accounts">
          {accounts.map((account) => {
            const isDefault = account.id === defaultAccount?.id;
            return (
              <List.Item
                key={account.id}
                icon={{
                  source: Icon.Building,
                  tintColor: account.problem || account.needsReconnect ? Color.Red : undefined,
                }}
                title={account.name}
                subtitle={account.problem ? undefined : whereLabel(account.host)}
                accessories={statusAccessories(account, isDefault)}
                actions={
                  <ActionPanel title={account.name}>
                    {account.source === "manual" ? (
                      <Action.Push
                        title="Replace Token"
                        icon={Icon.Key}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={<TokenForm account={account} onSaved={revalidate} />}
                      />
                    ) : (
                      <Action
                        title="Edit Token in Preferences"
                        icon={Icon.Key}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        onAction={openExtensionPreferences}
                      />
                    )}
                    {!isDefault && !account.problem && (
                      <Action
                        title="Set as Default"
                        icon={Icon.CheckCircle}
                        shortcut={Shortcuts.SetDefault}
                        onAction={() => makeDefault(account)}
                      />
                    )}
                    {!account.problem && (
                      <Action
                        title="Check Account"
                        icon={Icon.ArrowClockwise}
                        shortcut={Shortcuts.Reload}
                        onAction={() => refresh(account)}
                      />
                    )}
                    {!account.problem && (
                      <Action.OpenInBrowser
                        title="Open API Tokens"
                        url={apiTokensUrl(account)}
                        shortcut={Shortcuts.OpenApiTokens}
                      />
                    )}
                    {addAction}
                    {account.source === "manual" && (
                      <Action
                        title="Remove Account"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => remove(account)}
                      />
                    )}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
      {accounts.length > 0 && (
        <List.Section>
          <List.Item title="Add Account" icon={Icon.Plus} actions={<ActionPanel>{addAction}</ActionPanel>} />
        </List.Section>
      )}
    </List>
  );
}

export default withConstellaWP(ManageAccounts);
