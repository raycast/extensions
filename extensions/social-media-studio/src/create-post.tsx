import { Action, ActionPanel, Form, Icon, open, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { accountLabel, APP_URL, createPost, listAccounts, TEXT_PLATFORMS } from "./api";

type Values = {
  account: string;
  text: string;
  scheduledAt: Date | null;
};

export default function Command() {
  const {
    data: accounts,
    isLoading,
    error,
  } = usePromise(
    async () => {
      const all = await listAccounts();
      return all.filter((account) => TEXT_PLATFORMS.includes(account.platform));
    },
    [],
    { failureToastOptions: { title: "Could not load your accounts" } },
  );

  const { handleSubmit, itemProps, reset } = useForm<Values>({
    async onSubmit(values) {
      const account = accounts?.find((item) => `${item.platform}|${item.accountId}` === values.account);
      if (!account) return;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending post" });
      try {
        await createPost({
          text: values.text,
          platform: account.platform,
          accountId: account.accountId,
          scheduledAt: values.scheduledAt ?? undefined,
        });
        toast.style = Toast.Style.Success;
        toast.title = values.scheduledAt ? "Post scheduled" : "Post is publishing";
        toast.message = accountLabel(account);
        toast.primaryAction = {
          title: "Open in Browser",
          onAction: () => open(`${APP_URL}/posts`),
        };
        reset({ text: "", scheduledAt: null });
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Social media studio refused the post" });
      }
    },
    validation: {
      account: (value) => (value ? undefined : "Choose an account"),
      text: (value) => (value && value.trim() ? undefined : "Write the post"),
      scheduledAt: (value) => (value && value.getTime() < Date.now() ? "Pick a time in the future" : undefined),
    },
  });

  const noAccounts = !isLoading && !error && accounts !== undefined && accounts.length === 0;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Post" icon={Icon.Upload} onSubmit={handleSubmit} />
          <Action.OpenInBrowser url={`${APP_URL}/create-post`} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {error ? (
        <Form.Description
          title="Error"
          text={`Your accounts could not be loaded: ${error.message}\nCheck the API key in the extension preferences.`}
        />
      ) : null}
      {noAccounts ? (
        <Form.Description
          title="No Accounts"
          text="Connect an X, LinkedIn, Facebook, Threads, Bluesky or Mastodon account in Social media studio first."
        />
      ) : null}
      <Form.Dropdown title="Account" placeholder="Search accounts" {...itemProps.account}>
        {(accounts ?? []).map((account) => (
          <Form.Dropdown.Item
            key={`${account.platform}|${account.accountId}`}
            value={`${account.platform}|${account.accountId}`}
            title={accountLabel(account)}
          />
        ))}
      </Form.Dropdown>
      <Form.TextArea title="Post" placeholder="What do you want to share?" {...itemProps.text} />
      <Form.DatePicker title="Schedule" info="Leave empty to publish now." {...itemProps.scheduledAt} />
      <Form.Description text="Posts with pictures or videos, and Instagram, TikTok or YouTube posts, are made in the app." />
    </Form>
  );
}
