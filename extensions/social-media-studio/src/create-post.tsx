import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useRef } from "react";
import {
  Account,
  accountLabel,
  APP_URL,
  createDraft,
  createPost,
  listAccounts,
  POST_PLATFORMS,
  TEXT_PLATFORMS,
  UploadedFile,
  uploadMedia,
} from "./api";
import { mediaType, plural } from "./format";

type Values = {
  accounts: string[];
  text: string;
  media: string[];
  scheduledAt: Date | null;
};

const keyOf = (account: Account) => `${account.platform}|${account.accountId}`;

/** A request that got no answer may still have arrived, so it is not reported as a refusal. */
const reasonOf = (error: unknown) =>
  error instanceof TypeError
    ? "no answer came. Look at your posts before you send it again."
    : error instanceof Error
      ? error.message
      : String(error);

export default function Command({ fallbackText }: LaunchProps) {
  const {
    data: accounts,
    isLoading,
    error,
  } = usePromise(
    async () => {
      const all = await listAccounts();
      return all.filter((account) => POST_PLATFORMS.includes(account.platform));
    },
    [],
    { failureToastOptions: { title: "Could not load your accounts" } },
  );

  // Ignores a second submit while the first request is still running, so a post is never sent twice.
  const sending = useRef(false);
  const latestText = useRef("");
  // Files that are already uploaded: a second try after a refusal does not upload them again.
  const uploaded = useRef<{ key: string; files: UploadedFile[] }>({ key: "", files: [] });

  const { handleSubmit, itemProps, reset, setValue } = useForm<Values>({
    initialValues: { text: fallbackText ?? "", accounts: [], media: [] },
    onSubmit: (values) => send(values, false),
    validation: {
      accounts: (value) => (value?.length ? undefined : "Choose at least one account"),
      text: (value) => (value?.trim() ? undefined : "Write the post"),
      media: (value) =>
        value?.some((path) => !mediaType(path)) ? "Use JPEG, PNG, GIF, WebP, MP4, MOV or WebM files" : undefined,
      scheduledAt: (value) => (value && value.getTime() < Date.now() ? "Pick a time in the future" : undefined),
    },
  });

  async function send(values: Values, asDraft: boolean) {
    if (sending.current) return;
    const chosen = (accounts ?? []).filter((account) => values.accounts?.includes(keyOf(account)));
    const media = values.media ?? [];
    if (asDraft && !values.text?.trim() && media.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Write something first" });
      return;
    }
    const pictureOnly = chosen.find((account) => !TEXT_PLATFORMS.includes(account.platform));
    if (!asDraft && pictureOnly && media.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Add a picture or a video",
        message: `${accountLabel(pictureOnly)} does not take text alone`,
      });
      return;
    }
    sending.current = true;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: media.length ? "Uploading files" : asDraft ? "Saving draft" : "Sending post",
    });
    try {
      const key = media.join("\n");
      if (uploaded.current.key !== key) uploaded.current = { key, files: await uploadMedia(media) };
      const files = uploaded.current.files;
      toast.title = asDraft ? "Saving draft" : "Sending post";

      // One post, or one draft, per account: each has its own answer.
      const refused: { account?: Account; reason: string }[] = [];
      const targets: (Account | undefined)[] = chosen.length ? chosen : [undefined];
      for (const account of targets) {
        try {
          if (asDraft) await createDraft({ text: values.text, account, files });
          else if (account) {
            await createPost({ text: values.text, account, files, scheduledAt: values.scheduledAt ?? undefined });
          }
        } catch (error) {
          refused.push({ account, reason: reasonOf(error) });
        }
      }

      const done = targets.length - refused.length;
      if (refused.length === 0) {
        toast.style = Toast.Style.Success;
        toast.title = asDraft
          ? done === 1
            ? "Draft saved"
            : `${plural(done, "draft")} saved`
          : `${done === 1 ? "Post" : plural(done, "post")} ${values.scheduledAt ? "scheduled" : done === 1 ? "is publishing" : "are publishing"}`;
        toast.message = chosen.length === 1 ? accountLabel(chosen[0]) : undefined;
        toast.primaryAction = {
          title: "Open in Browser",
          onAction: () => open(asDraft ? `${APP_URL}/posts?postStatus=DRAFT` : `${APP_URL}/posts`),
        };
        // Clear the form only if nobody changed it while the request was running.
        if (latestText.current === values.text) reset({ text: "", media: [], scheduledAt: null });
      } else {
        // The accounts that went out are deselected, so that a second submit sends only the rest.
        setValue(
          "accounts",
          refused.flatMap(({ account }) => (account ? [keyOf(account)] : [])),
        );
        toast.style = Toast.Style.Failure;
        toast.title = done ? `${done} of ${targets.length} sent` : asDraft ? "Draft not saved" : "Post not sent";
        toast.message = refused
          .map(({ account, reason }) => (account ? `${accountLabel(account)}: ${reason}` : reason))
          .join("\n");
      }
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Could not upload the files" });
    } finally {
      sending.current = false;
    }
  }

  latestText.current = itemProps.text.value ?? "";

  const noAccounts = !isLoading && !error && accounts !== undefined && accounts.length === 0;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Post" icon={Icon.Upload} onSubmit={handleSubmit} />
          <Action.SubmitForm
            title="Save as Draft"
            icon={Icon.Document}
            shortcut={Keyboard.Shortcut.Common.Save}
            onSubmit={(values: Values) => send(values, true)}
          />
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
          text="Connect an X, LinkedIn, Facebook, Instagram, Threads, Bluesky or Mastodon account in Social media studio first."
        />
      ) : null}
      <Form.TagPicker title="Accounts" placeholder="Choose one or more accounts" {...itemProps.accounts}>
        {(accounts ?? []).map((account) => (
          <Form.TagPicker.Item key={keyOf(account)} value={keyOf(account)} title={accountLabel(account)} />
        ))}
      </Form.TagPicker>
      <Form.TextArea title="Post" placeholder="What do you want to share?" {...itemProps.text} />
      <Form.FilePicker
        title="Pictures or Video"
        allowMultipleSelection
        canChooseDirectories={false}
        info="JPEG, PNG, GIF, WebP, MP4, MOV or WebM. Each network has its own limits, and a refused file is named with the reason."
        {...itemProps.media}
      />
      <Form.DatePicker title="Schedule" info="Leave empty to publish now." {...itemProps.scheduledAt} />
      <Form.Description text="TikTok, YouTube, and Pinterest ask for more settings, so their posts are made in the app." />
    </Form>
  );
}
