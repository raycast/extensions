import { Action, ActionPanel, Form, Icon, open, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedPromise, useCachedState, useForm } from "@raycast/utils";
import { createPost, getCacheScope, listAccounts, WEB_URL } from "../lib/api";
import { formatWhen } from "../lib/dates";
import { fromWhenValue, toWhenValue, type When } from "../lib/form-drafts";
import { findMediaProblem, uploadFiles } from "../lib/media";
import { getPlatformIcon, getPlatformName, joinPlatforms, TIKTOK_PRIVACY } from "../lib/platforms";
import { describeSaved } from "../lib/posts";
import { showError } from "../lib/show-error";
import type { Platform, TikTokPrivacy } from "../lib/types";
import { useOneAtATime } from "../lib/use-one-at-a-time";
import { RetryActions } from "./retry-actions";

export interface PostFormValues extends Form.Values {
  caption: string;
  accountIds: string[];
  files: string[];
  /** With the API key it was written with, see form-drafts. */
  when: string;
  scheduledFor: Date | null;
  tiktokPrivacy: string;
  tiktokComments: boolean;
  pinterestBoardId: string;
  pinterestTitle: string;
  pinterestLink: string;
}

const SUBMIT: Record<When, { title: string; icon: Icon }> = {
  schedule: { title: "Schedule Post", icon: Icon.Calendar },
  now: { title: "Publish Now", icon: Icon.Airplane },
  draft: { title: "Save Draft", icon: Icon.Document },
};

const PIN_TITLE_MAX = 100;

interface PostFormProps {
  draftValues?: Partial<PostFormValues>;
  /** Only for a form at the root: Raycast keeps what was typed when it closes. */
  enableDrafts?: boolean;
  /** Set when the form was opened from a list, which it goes back to. */
  onSaved?: () => void;
}

export function PostForm({ draftValues, enableDrafts, onSaved }: PostFormProps) {
  const { pop } = useNavigation();
  const runOnce = useOneAtATime();
  const scope = getCacheScope();
  const [lastAccountIds, setLastAccountIds] = useCachedState<string[]>(`last-account-ids-${scope}`, []);
  const {
    data: accounts,
    error: accountsError,
    isLoading,
    revalidate,
  } = useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- only there to be part of the cache's key
    (_scope: string) => listAccounts(),
    [scope],
    {
      onError: (error) => void showError(error, "Couldn't load your accounts"),
    },
  );
  const active = (accounts ?? []).filter(({ isActive }) => isActive !== false);
  const disconnected = (accounts ?? []).filter(({ isActive }) => isActive === false);

  const { handleSubmit, itemProps, values, reset, focus } = useForm<PostFormValues>({
    initialValues: {
      caption: draftValues?.caption ?? "",
      accountIds: draftValues?.accountIds ?? lastAccountIds,
      files: draftValues?.files ?? [],
      when: draftValues?.when ?? toWhenValue("schedule"),
      scheduledFor: draftValues?.scheduledFor ?? null,
      tiktokPrivacy: draftValues?.tiktokPrivacy ?? "",
      tiktokComments: draftValues?.tiktokComments ?? false,
      pinterestBoardId: draftValues?.pinterestBoardId ?? "",
      pinterestTitle: draftValues?.pinterestTitle ?? "",
      pinterestLink: draftValues?.pinterestLink ?? "",
    },
    validation: {
      caption: (value): string | undefined =>
        value?.trim() || values.files.length > 0 ? undefined : "Write something, or add a photo or video",
      accountIds: (value): string | undefined =>
        isDraft || active.some(({ id }) => value?.includes(id)) ? undefined : "Pick at least one account",
      files: (value) => findMediaProblem(value ?? []),
      scheduledFor: (value): string | undefined => {
        if (when !== "schedule") {
          return undefined;
        }
        if (!value) {
          return "Pick a day and time";
        }
        return value.getTime() > Date.now() ? undefined : "Pick a time that is still ahead";
      },
      tiktokPrivacy: (value): string | undefined =>
        goesTo("tiktok") && !isDraft && !value ? "Choose who can see it" : undefined,
      pinterestBoardId: (value): string | undefined =>
        goesTo("pinterest") && !isDraft && !value ? "Pick a board" : undefined,
      pinterestTitle: (value) =>
        (value?.length ?? 0) > PIN_TITLE_MAX ? `A pin's title takes up to ${PIN_TITLE_MAX} characters` : undefined,
    },
    onSubmit: (submitted) => runOnce(() => save(submitted)),
  });

  const when = fromWhenValue(values.when);
  const isDraft = when === "draft";
  const selected = active.filter(({ id }) => values.accountIds?.includes(id));
  const goesTo = (platform: Platform) => selected.some((account) => account.platform === platform);
  const boards = selected.flatMap((account) => account.boards ?? []);
  const boardsError = selected.find((account) => account.boardsError)?.boardsError;

  async function save(submitted: PostFormValues) {
    const accountIds = selected.map(({ id }) => id);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving your post" });
    try {
      if (submitted.files.length > 0) {
        toast.title = submitted.files.length === 1 ? "Uploading your file" : "Uploading your files";
      }
      const mediaUrls = await uploadFiles(submitted.files);
      toast.title = "Saving your post";
      const saved = await createPost({
        accountIds,
        caption: submitted.caption,
        ...(mediaUrls.length > 0 ? { mediaUrls } : {}),
        ...(when === "now" ? { postNow: true } : {}),
        ...(isDraft ? { isDraft: true } : {}),
        ...(when === "schedule" ? { scheduledFor: submitted.scheduledFor?.toISOString() } : {}),
        ...(goesTo("tiktok") && submitted.tiktokPrivacy
          ? { tiktokPrivacy: submitted.tiktokPrivacy as TikTokPrivacy, tiktokComments: submitted.tiktokComments }
          : {}),
        ...(goesTo("pinterest")
          ? {
              pinterestBoardId: submitted.pinterestBoardId || undefined,
              pinterestTitle: submitted.pinterestTitle || undefined,
              pinterestLink: submitted.pinterestLink || undefined,
            }
          : {}),
      });

      setLastAccountIds(accountIds);
      toast.style = Toast.Style.Success;
      toast.title = describeSaved(saved, when);
      toast.message =
        saved.status !== "draft" && when === "schedule" && submitted.scheduledFor
          ? formatWhen(submitted.scheduledFor)
          : undefined;
      toast.primaryAction = { title: "Open Postrippl", onAction: () => open(`${WEB_URL}/posts`) };
      if (onSaved) {
        onSaved();
        pop();
        return;
      }
      reset({
        accountIds,
        caption: "",
        files: [],
        when: toWhenValue("schedule"),
        scheduledFor: null,
        pinterestTitle: "",
        pinterestLink: "",
      });
      focus("caption");
    } catch (error) {
      // The form keeps everything, so sending it again is one key away.
      await showError(error, "Your post wasn't saved");
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={SUBMIT[when].icon} onSubmit={handleSubmit} title={SUBMIT[when].title} />
          <Action.OpenInBrowser icon={Icon.AddPerson} title="Connect an Account" url={`${WEB_URL}/sns`} />
          {accountsError && !isLoading && <RetryActions error={accountsError} onRetry={revalidate} />}
        </ActionPanel>
      }
      enableDrafts={enableDrafts}
      isLoading={isLoading}
    >
      <Form.TextArea placeholder="What do you want to post?" title="Post" {...itemProps.caption} />
      <Form.TagPicker placeholder="Pick where it goes" title="Accounts" {...itemProps.accountIds}>
        {active.map((account) => (
          <Form.TagPicker.Item
            icon={getPlatformIcon(account.platform)}
            key={account.id}
            title={`${account.username} (${getPlatformName(account.platform)})`}
            value={account.id}
          />
        ))}
      </Form.TagPicker>
      {accountsError && !isLoading && (
        <Form.Description
          text={`Your accounts didn't load. ${accountsError.message} Try again from the actions (⌘K).`}
        />
      )}
      {!accountsError && accounts?.length === 0 && (
        <Form.Description text="No account is connected yet. Connect one in Postrippl from the actions (⌘K). You can already save a draft." />
      )}
      {disconnected.length > 0 && (
        <Form.Description
          text={`Reconnect ${joinPlatforms(disconnected.map(({ platform }) => platform))} in Postrippl to post there.`}
        />
      )}
      <Form.FilePicker
        allowMultipleSelection
        canChooseDirectories={false}
        info="One video, or up to 35 photos. Each app publishes as many as it takes."
        title="Photos or Video"
        {...itemProps.files}
      />

      <Form.Separator />

      <Form.Dropdown title="When" {...itemProps.when}>
        <Form.Dropdown.Item icon={Icon.Calendar} title="Schedule" value={toWhenValue("schedule")} />
        <Form.Dropdown.Item icon={Icon.Airplane} title="Publish Now" value={toWhenValue("now")} />
        <Form.Dropdown.Item icon={Icon.Document} title="Save as Draft" value={toWhenValue("draft")} />
      </Form.Dropdown>
      {when === "schedule" && (
        <Form.DatePicker
          min={new Date()}
          title="Date and Time"
          type={Form.DatePicker.Type.DateTime}
          {...itemProps.scheduledFor}
        />
      )}

      {goesTo("tiktok") && (
        <>
          <Form.Separator />
          <Form.Dropdown title="TikTok: Who Can See It" {...itemProps.tiktokPrivacy}>
            <Form.Dropdown.Item title="Choose…" value="" />
            {TIKTOK_PRIVACY.map(({ value, title }) => (
              <Form.Dropdown.Item key={value} title={title} value={value} />
            ))}
          </Form.Dropdown>
          <Form.Checkbox label="Let people comment" title="TikTok: Comments" {...itemProps.tiktokComments} />
        </>
      )}

      {goesTo("pinterest") && (
        <>
          <Form.Separator />
          <Form.Dropdown title="Pinterest: Board" {...itemProps.pinterestBoardId}>
            <Form.Dropdown.Item title="Choose…" value="" />
            {boards.map((board) => (
              <Form.Dropdown.Item key={board.id} title={board.name} value={board.id} />
            ))}
          </Form.Dropdown>
          {boardsError && <Form.Description text="Your boards didn't load. Reconnect Pinterest in Postrippl." />}
          <Form.TextField placeholder="Optional" title="Pinterest: Title" {...itemProps.pinterestTitle} />
          <Form.TextField placeholder="https://… (optional)" title="Pinterest: Link" {...itemProps.pinterestLink} />
        </>
      )}
    </Form>
  );
}
