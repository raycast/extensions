import type { MediaType, TikTokCreatorInfoResponse } from "@publishq/sdk";
import { Action, ActionPanel, Form, Icon, LaunchProps, open, showToast, Toast } from "@raycast/api";
import { useCachedPromise, useCachedState, useForm } from "@raycast/utils";
import { useMemo, useState } from "react";
import { ApiKeyRequired } from "./components/api-key-required";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { ALL_WORKSPACES, WorkspaceFormDropdown } from "./components/workspace-dropdown";
import { ACCOUNTS_URL, fileFromPath, postUrl, PublishQApiError, unwrap } from "./lib/api";
import { isVideoFile } from "./lib/media";
import {
  accountDisplayName,
  buildCreatePostRequest,
  platformLabel,
  PostContext,
  PostFormValues,
  PostMode,
  successMessage,
  tiktokAccountIds,
  validatePostForm,
} from "./lib/posts";
import { nextSlot, TIME_SLOTS } from "./lib/schedule";
import {
  consentText,
  disclosureNotice,
  EMPTY_TIKTOK_VALUES,
  mergeCreatorInfo,
  privacyLabel,
  TIKTOK_BRANDED_CONTENT_URL,
  TIKTOK_MUSIC_USAGE_URL,
} from "./lib/tiktok";
import { accountAvatar } from "./lib/ui";

type FormValues = Omit<PostFormValues, "mode"> & { mode: string };

export interface LibraryMedia {
  id: string;
  type: MediaType;
}

export interface CreatePostLaunchContext {
  accountIds?: string[];
  media?: LibraryMedia[];
}

function emptyValues(): FormValues {
  const slot = nextSlot();
  return {
    content: "",
    files: [],
    accountIds: [],
    mode: "draft",
    scheduleDate: slot.date,
    scheduleTime: slot.time,
    ...EMPTY_TIKTOK_VALUES,
  };
}

function describeLibraryMedia(media: LibraryMedia[]): string {
  const videos = media.filter((item) => item.type === "VIDEO").length;
  const images = media.length - videos;
  const parts = [
    images ? `${images} image${images === 1 ? "" : "s"}` : "",
    videos ? `${videos} video${videos === 1 ? "" : "s"}` : "",
  ];
  return `${parts.filter(Boolean).join(" and ")} from your media library`;
}

function CreatePost({
  client,
  draftValues,
  libraryMedia,
  startInAllWorkspaces,
}: ClientProps & { draftValues?: Partial<FormValues>; libraryMedia: LibraryMedia[]; startInAllWorkspaces: boolean }) {
  const [savedWorkspaceId, setSavedWorkspaceId] = useCachedState("create-post-workspace", ALL_WORKSPACES);
  const [showAllWorkspaces, setShowAllWorkspaces] = useState(startInAllWorkspaces);
  const workspaceId = showAllWorkspaces ? ALL_WORKSPACES : savedWorkspaceId;
  const setWorkspaceId = (id: string) => {
    setShowAllWorkspaces(false);
    setSavedWorkspaceId(id);
  };

  const {
    data: accounts = [],
    isLoading: isLoadingAccounts,
    error,
  } = useCachedPromise(
    async (workspace: string) =>
      (await unwrap(client.accounts.list(workspace ? { workspaceId: workspace } : undefined))).accounts,
    [workspaceId],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load your accounts" } },
  );

  const sortedAccounts = useMemo(
    () =>
      [...accounts].sort(
        (a, b) => a.platform.localeCompare(b.platform) || accountDisplayName(a).localeCompare(accountDisplayName(b)),
      ),
    [accounts],
  );

  const { handleSubmit, itemProps, values, setValue, setValidationError, reset } = useForm<FormValues>({
    initialValues: { ...emptyValues(), ...draftValues },
    async onSubmit(formValues) {
      const postValues: PostFormValues = { ...formValues, mode: formValues.mode as PostMode };
      const errors = validatePostForm(postValues, context);
      const fields = Object.keys(errors) as (keyof FormValues)[];
      if (fields.length > 0) {
        fields.forEach((field) => setValidationError(field, errors[field]));
        return false;
      }

      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving post…" });
      try {
        const uploadedMediaIds: string[] = [];
        for (const [index, filePath] of postValues.files.entries()) {
          toast.title = `Uploading media ${index + 1} of ${postValues.files.length}…`;
          const media = await unwrap(client.media.upload({ file: await fileFromPath(filePath) }));
          uploadedMediaIds.push(media.id);
        }

        toast.title = "Saving post…";
        const post = await unwrap(client.posts.create(buildCreatePostRequest(postValues, context, uploadedMediaIds)));

        toast.style = Toast.Style.Success;
        toast.title = successMessage(postValues.mode, postValues.accountIds.length);
        toast.primaryAction = { title: "Open in PublishQ", onAction: () => open(postUrl(post.id)) };
        reset({ ...emptyValues(), accountIds: formValues.accountIds, mode: formValues.mode });
        return true;
      } catch (submitError) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not create the post";
        toast.message = submitError instanceof Error ? submitError.message : String(submitError);
        return false;
      }
    },
  });

  const selectedTikTokIds = tiktokAccountIds(values.accountIds, accounts);
  const isVideo = values.files.some(isVideoFile) || libraryMedia.some((item) => item.type === "VIDEO");

  const { data: creatorInfos, isLoading: isLoadingCreatorInfo } = useCachedPromise(
    async (ids: string[]) =>
      Promise.all(ids.map((id) => unwrap<TikTokCreatorInfoResponse>(client.accounts.getTikTokCreatorInfo(id)))),
    [selectedTikTokIds],
    {
      execute: selectedTikTokIds.length > 0,
      failureToastOptions: { title: "Could not load your TikTok posting options" },
    },
  );
  const tiktokCreatorInfo = selectedTikTokIds.length > 0 ? mergeCreatorInfo(creatorInfos ?? []) : undefined;

  const context: PostContext = {
    accounts,
    libraryMediaIds: libraryMedia.map((item) => item.id),
    isVideo,
    tiktokCreatorInfo,
  };

  if (error instanceof PublishQApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  const brandedContent = values.tiktokDisclose && values.tiktokBrandedContent;
  const privacyOptions = (tiktokCreatorInfo?.privacyLevelOptions ?? []).filter(
    (option) => !(brandedContent && option === "SELF_ONLY"),
  );
  const notice = disclosureNotice(values);
  const submitTitle =
    values.mode === "now" ? "Publish Now" : values.mode === "schedule" ? "Schedule Post" : "Save Draft";

  return (
    <Form
      isLoading={isLoadingAccounts || isLoadingCreatorInfo}
      enableDrafts
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={submitTitle}
            icon={values.mode === "now" ? Icon.Upload : values.mode === "schedule" ? Icon.Calendar : Icon.Pencil}
            onSubmit={handleSubmit}
          />
          <Action.OpenInBrowser title="Connect Accounts in PublishQ" icon={Icon.Plus} url={ACCOUNTS_URL} />
          {selectedTikTokIds.length > 0 && (
            <ActionPanel.Section title="TikTok">
              <Action.OpenInBrowser title="Open TikTok Music Usage Confirmation" url={TIKTOK_MUSIC_USAGE_URL} />
              {brandedContent && (
                <Action.OpenInBrowser title="Open TikTok Branded Content Policy" url={TIKTOK_BRANDED_CONTENT_URL} />
              )}
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    >
      <Form.TextArea
        title="Post"
        placeholder="What do you want to share?"
        enableMarkdown={false}
        {...itemProps.content}
      />
      <Form.FilePicker
        title="Media"
        info="Images or videos. Instagram, TikTok and YouTube need at least one."
        allowMultipleSelection
        canChooseDirectories={false}
        {...itemProps.files}
      />
      {libraryMedia.length > 0 && <Form.Description title="Attached" text={describeLibraryMedia(libraryMedia)} />}
      <WorkspaceFormDropdown
        client={client}
        value={workspaceId}
        onChange={(id) => {
          if (id === workspaceId) return;
          setWorkspaceId(id);
          setValue("accountIds", []);
        }}
      />
      <Form.TagPicker title="Accounts" placeholder="Pick where to post" {...itemProps.accountIds}>
        {sortedAccounts.map((account) => (
          <Form.TagPicker.Item
            key={account.id}
            value={account.id}
            title={`${accountDisplayName(account)} (${platformLabel(account.platform)})`}
            icon={accountAvatar(account)}
          />
        ))}
      </Form.TagPicker>
      <Form.Separator />
      <Form.Dropdown title="When" {...itemProps.mode}>
        <Form.Dropdown.Item value="draft" title="Save as Draft" icon={Icon.Pencil} />
        <Form.Dropdown.Item value="schedule" title="Schedule" icon={Icon.Calendar} />
        <Form.Dropdown.Item value="now" title="Publish Now" icon={Icon.Upload} />
      </Form.Dropdown>
      {values.mode === "schedule" && (
        <>
          <Form.DatePicker title="Date" type={Form.DatePicker.Type.Date} {...itemProps.scheduleDate} />
          <Form.Dropdown title="Time" info="Your local time" {...itemProps.scheduleTime}>
            {TIME_SLOTS.map((slot) => (
              <Form.Dropdown.Item key={slot} value={slot} title={slot} />
            ))}
          </Form.Dropdown>
        </>
      )}
      {selectedTikTokIds.length > 0 && (
        <>
          <Form.Separator />
          <Form.Description title="TikTok" text="Choose how this post appears on TikTok." />
          <Form.Dropdown title="Who Can View This Post?" {...itemProps.tiktokPrivacy}>
            <Form.Dropdown.Item value="" title="Select privacy level" />
            {privacyOptions.map((option) => (
              <Form.Dropdown.Item key={option} value={option} title={privacyLabel(option)} />
            ))}
          </Form.Dropdown>
          {tiktokCreatorInfo?.commentDisabled ? (
            <Form.Description title="Allow Users To" text="Comments are disabled in your TikTok account settings." />
          ) : (
            <Form.Checkbox title="Allow Users To" label="Comment" {...itemProps.tiktokAllowComment} />
          )}
          {isVideo &&
            (tiktokCreatorInfo?.duetDisabled ? (
              <Form.Description text="Duets are disabled in your TikTok account settings." />
            ) : (
              <Form.Checkbox label="Duet" {...itemProps.tiktokAllowDuet} />
            ))}
          {isVideo &&
            (tiktokCreatorInfo?.stitchDisabled ? (
              <Form.Description text="Stitches are disabled in your TikTok account settings." />
            ) : (
              <Form.Checkbox label="Stitch" {...itemProps.tiktokAllowStitch} />
            ))}
          <Form.Checkbox
            title="Disclose Content"
            label="This post promotes goods or services"
            info="Turn on to disclose that this post promotes goods or services in exchange for something of value."
            {...itemProps.tiktokDisclose}
          />
          {values.tiktokDisclose && (
            <>
              <Form.Checkbox
                label="Your brand"
                info="You are promoting yourself or your own business."
                {...itemProps.tiktokYourBrand}
              />
              <Form.Checkbox
                label="Branded content"
                info="You are promoting another brand or a third party. Visibility for branded content can't be private."
                {...itemProps.tiktokBrandedContent}
              />
              {notice && <Form.Description text={notice} />}
            </>
          )}
          {isVideo ? (
            <Form.Checkbox title="AI-Generated Content" label="Made with AI" {...itemProps.tiktokAiGenerated} />
          ) : (
            <Form.Checkbox title="Music" label="Add recommended music" {...itemProps.tiktokAutoAddMusic} />
          )}
          <Form.Description text={consentText(values)} />
        </>
      )}
    </Form>
  );
}

const CreatePostCommand = withApiKey(CreatePost);

export default function Command(
  props: LaunchProps<{ draftValues: Partial<FormValues>; launchContext: CreatePostLaunchContext }>,
) {
  const { accountIds, media = [] } = props.launchContext ?? {};
  const draft = props.draftValues;
  const draftValues: Partial<FormValues> | undefined =
    draft || accountIds
      ? {
          ...draft,
          ...(draft?.scheduleDate ? { scheduleDate: new Date(draft.scheduleDate) } : {}),
          ...(accountIds ? { accountIds } : {}),
        }
      : undefined;
  return (
    <CreatePostCommand draftValues={draftValues} libraryMedia={media} startInAllWorkspaces={Boolean(accountIds)} />
  );
}
