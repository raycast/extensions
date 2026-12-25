import {
  Action,
  ActionPanel,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  open,
  openExtensionPreferences,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise, useForm, useLocalStorage } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";

import {
  APP_LINKS,
  createPosts,
  isAuthError,
  isPostable,
  isVideoFile,
  listConnections,
  SUPPORTED_EXTENSIONS,
  uploadFile,
  validateMediaFile,
  withWorkspace,
} from "./lib/api";
import { COMMAND, openCommand } from "./lib/commands";
import { describeError, NO_WORKSPACES, showErrorToast } from "./lib/errors";
import { firstLine, formatWhen } from "./lib/format";
import {
  connectionLabel,
  CAPTION_AS_DESCRIPTION_PLATFORMS,
  DESCRIPTION_PLATFORMS,
  CONTENT_KIND,
  type ContentKind,
  supportsContent,
  OPTIONAL_TITLE_PLATFORMS,
  platformName,
  TITLE_PLATFORMS,
} from "./lib/platforms";
import { POST_STATUS, PUBLISH_MODE, type Connection, type Platform, type PostTarget } from "./lib/types";
import { useWorkspace } from "./lib/workspace";

const WHEN = { Now: "now", Schedule: "schedule", Draft: "draft" } as const;

const SUBMIT_LABEL: Record<string, { title: string; icon: Icon }> = {
  [WHEN.Now]: { title: "Publish Post", icon: Icon.Upload },
  [WHEN.Schedule]: { title: "Schedule Post", icon: Icon.Calendar },
  [WHEN.Draft]: { title: "Save Draft", icon: Icon.SaveDocument },
};

const KIND_PHRASE: Record<ContentKind, string> = {
  [CONTENT_KIND.Video]: "videos",
  [CONTENT_KIND.Image]: "images",
  [CONTENT_KIND.Text]: "text-only posts (attach an image or video)",
};

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// Raycast on Windows shows only a date in a DateTime picker, so the time is its own dropdown.
const TIME_STEP_MINUTES = 15;
const TIME_SLOTS = Array.from({ length: (24 * 60) / TIME_STEP_MINUTES }, (_, i) =>
  timeSlot(Math.floor((i * TIME_STEP_MINUTES) / 60), (i * TIME_STEP_MINUTES) % 60),
);

/** A dropdown item for hours:minutes: value "HH:MM", label in the user's time format. */
function timeSlot(hours: number, minutes: number): { value: string; label: string } {
  const value = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  const label = new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return { value, label };
}

/**
 * Reads a typed time: "13", "13:02", "13.02", "1302", "1:02 pm", "1pm".
 * Returns the slot for it, or undefined when it isn't a time.
 */
function parseTypedTime(text: string): { value: string; label: string } | undefined {
  const match = text
    .trim()
    .toLowerCase()
    .match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm|a|p)?$/);
  if (!match) return undefined;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const meridiem = match[3]?.[0];
  if (meridiem) {
    if (hours < 1 || hours > 12) return undefined;
    hours = (hours % 12) + (meridiem === "p" ? 12 : 0);
  }
  if (hours > 23 || minutes > 59) return undefined;
  return timeSlot(hours, minutes);
}

/** The next full hour as "HH:MM", the default time for a new scheduled post. */
function nextHourSlot(): string {
  return `${String((new Date().getHours() + 1) % 24).padStart(2, "0")}:00`;
}

/** The picked day at the picked "HH:MM" time, in local time. */
function combineDateTime(date: Date | null, time: string): Date | undefined {
  if (!date) return undefined;
  const [hours, minutes] = time.split(":").map(Number);
  const at = new Date(date);
  at.setHours(hours, minutes, 0, 0);
  return at;
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

interface FormValues {
  caption: string;
  accounts: string[];
  media: string[];
  title: string;
  description: string;
  when: string;
  scheduledFor: Date | null;
  time: string;
}

export default function CreatePost() {
  const ws = useWorkspace();
  const { workspaceId } = ws;
  const {
    data: connections = [],
    isLoading: connectionsLoading,
    error: connectionsError,
  } = useCachedPromise((id?: string) => withWorkspace(id, listConnections), [workspaceId], {
    execute: ws.ready,
    keepPreviousData: true,
  });
  const isLoading = ws.isLoading || connectionsLoading;
  const error = ws.error ?? connectionsError;
  const noWorkspaces = ws.isOrgKey && !ws.isLoading && !ws.error && ws.workspaces.length === 0;
  // Accounts picked in the last post, per workspace (key: workspace id, or "" for a workspace key).
  const { value: lastAccountsByWorkspace, setValue: setLastAccountsByWorkspace } = useLocalStorage<
    Record<string, string[]>
  >("last-accounts-by-workspace", {});
  const lastAccounts = lastAccountsByWorkspace?.[workspaceId ?? ""];
  const setLastAccounts = (ids: string[]) =>
    setLastAccountsByWorkspace({ ...lastAccountsByWorkspace, [workspaceId ?? ""]: ids });
  const [submitting, setSubmitting] = useState(false);
  const [timeSearch, setTimeSearch] = useState("");

  const postable = useMemo(() => connections.filter(isPostable), [connections]);
  const broken = useMemo(() => connections.filter((c) => c.isActive !== false && !isPostable(c)), [connections]);
  const byId = useMemo(() => new Map(connections.map((c) => [c.id, c])), [connections]);

  const { handleSubmit, itemProps, values, setValue, setValidationError, reset } = useForm<FormValues>({
    initialValues: {
      caption: "",
      accounts: [],
      media: [],
      title: "",
      description: "",
      when: WHEN.Now,
      scheduledFor: null,
      time: nextHourSlot(),
    },
    validation: {
      accounts: (value) => {
        if (!value || value.length === 0) return "Pick at least one account";
      },
      media: (value) => (value && value[0] ? validateMediaFile(value[0]) : undefined),
    },
    onSubmit: async (form) => {
      const selected = form.accounts.map((id) => byId.get(id)).filter((c): c is Connection => !!c);
      const mediaPath = form.media[0];
      const caption = form.caption.trim();
      const isDraft = form.when === WHEN.Draft;

      // Cross-field checks the per-field validators can't do.
      const scheduledAt = form.when === WHEN.Schedule ? combineDateTime(form.scheduledFor, form.time) : undefined;
      if (form.when === WHEN.Schedule) {
        const time = scheduledAt?.getTime();
        const problem = !time
          ? "Pick a date"
          : time <= Date.now()
            ? "Pick a time in the future"
            : time > Date.now() + ONE_YEAR_MS
              ? "Pick a time within a year"
              : undefined;
        if (problem) {
          // A past time on today's date is the time's fault, not the date's.
          const pastToday = !!time && time <= Date.now() && form.scheduledFor! >= startOfToday();
          setValidationError(pastToday ? "time" : "scheduledFor", problem);
          return false;
        }
      }
      if (!mediaPath && !caption) {
        setValidationError("caption", "Write a caption or attach an image or video");
        return false;
      }
      // Accounts whose platform can't take this content would only become failed
      // posts, so they're left out (after saying which).
      const kind: ContentKind = !mediaPath
        ? CONTENT_KIND.Text
        : isVideoFile(mediaPath)
          ? CONTENT_KIND.Video
          : CONTENT_KIND.Image;
      const targets = selected.filter((c) => supportsContent(c.platform, kind));
      const skipped = selected.filter((c) => !supportsContent(c.platform, kind));
      const skipReason = `${listNames(skipped.map((c) => c.platform))} can't post ${KIND_PHRASE[kind]}`;
      if (targets.length === 0) {
        setValidationError("accounts", `${skipReason}. Pick other accounts or change the media.`);
        return false;
      }

      // The other pre-checks only warn: the user can post anyway and the API
      // reports any account it can't post to. A draft isn't posted yet, so it skips them.
      const warnings: string[] = [];
      if (skipped.length > 0) {
        warnings.push(`${skipReason}, so ${skipped.length === 1 ? "that account is" : "those accounts are"} skipped.`);
      }
      const needTitle = targets.map((c) => c.platform).filter((p) => p in TITLE_PLATFORMS);
      if (!isDraft && needTitle.length > 0 && !form.title.trim() && !firstLine(caption)) {
        warnings.push(`${listNames(needTitle)} posts need a title. Add one, or a caption to take it from.`);
      }
      if (warnings.length > 0) {
        const postAnyway = await confirmAlert({
          title: skipped.length > 0 ? "Some accounts won't get this post" : "Some accounts may not get this post",
          message: warnings.join("\n\n"),
          icon: Icon.Warning,
          primaryAction: { title: `Continue With ${targets.length} ${targets.length === 1 ? "Account" : "Accounts"}` },
          dismissAction: { title: "Cancel" },
        });
        if (!postAnyway) return false;
      }

      setSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating post" });
      try {
        let uploadId: string | undefined;
        if (mediaPath) {
          toast.title = "Uploading media";
          toast.message = "0%";
          uploadId = await withWorkspace(workspaceId, () =>
            uploadFile(mediaPath, (fraction) => {
              toast.message = `${Math.min(100, Math.round(fraction * 100))}%`;
            }),
          );
          toast.message = "Processing";
        }

        toast.title = isDraft ? "Saving draft" : form.when === WHEN.Schedule ? "Scheduling post" : "Publishing post";
        toast.message = undefined;
        const scheduledFor = scheduledAt?.toISOString();

        const posts = await withWorkspace(workspaceId, () =>
          createPosts({
            upload_id: uploadId,
            publish_mode: isDraft ? PUBLISH_MODE.Draft : scheduledFor ? PUBLISH_MODE.Scheduled : PUBLISH_MODE.Immediate,
            scheduled_for: scheduledFor,
            caption,
            targets: targets.map((c) => buildTarget(c, caption, form.title.trim(), form.description.trim())),
          }),
        );

        void setLastAccounts(form.accounts);
        const failed = posts.filter((p) => p.status === POST_STATUS.Failed);
        const okCount = posts.length - failed.length;
        const libraryUrl = isDraft ? APP_LINKS.drafts() : scheduledFor ? APP_LINKS.scheduled() : APP_LINKS.published();

        if (okCount === 0) {
          toast.style = Toast.Style.Failure;
          toast.title = posts.length === 1 ? "The post failed" : "All posts failed";
          toast.message = failureSummary(failed, byId);
          toast.primaryAction = { title: "Open Failed Posts", onAction: () => open(APP_LINKS.failed()) };
          return;
        }

        toast.style = failed.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
        const accountCount = `${okCount} ${okCount === 1 ? "account" : "accounts"}`;
        toast.title = isDraft
          ? `Saved as a draft for ${accountCount}`
          : scheduledFor
            ? `Scheduled for ${formatWhen(scheduledFor)}`
            : `Publishing to ${accountCount}`;
        toast.message = failed.length > 0 ? `${failed.length} failed. ${failureSummary(failed, byId)}` : undefined;
        toast.primaryAction = {
          title: isDraft ? "Open Drafts in ShortSync" : "Open in ShortSync",
          onAction: () => open(libraryUrl),
        };
        // Scheduled Posts lists upcoming and failed posts, not drafts.
        toast.secondaryAction = isDraft
          ? undefined
          : { title: "Show Scheduled Posts", onAction: () => void openCommand(COMMAND.ScheduledPosts) };

        reset({
          caption: "",
          accounts: form.accounts,
          media: [],
          title: "",
          description: "",
          when: WHEN.Now,
          scheduledFor: null,
          time: nextHourSlot(),
        });
        await popToRoot({ clearSearchBar: true });
      } catch (err) {
        await showErrorToast(err, toast);
      } finally {
        setSubmitting(false);
      }
    },
  });

  // Preselect the accounts used last time, once connections are known.
  useEffect(() => {
    if (values.accounts.length > 0 || !lastAccounts?.length || postable.length === 0) return;
    const stillThere = lastAccounts.filter((id) => postable.some((c) => c.id === id));
    if (stillThere.length > 0) setValue("accounts", stillThere);
  }, [lastAccounts, postable]);

  const setAccounts = (ids: string[]) => {
    setValue("accounts", ids);
    if (ids.length > 0) setValidationError("accounts", undefined);
  };

  // The typed time first, then the picked time if it's not a slot (the dropdown
  // needs its value among the items), then the slots matching the search.
  const timeOptions = useMemo(() => {
    const typed = parseTypedTime(timeSearch);
    const picked = TIME_SLOTS.some((s) => s.value === values.time) ? undefined : parseTypedTime(values.time);
    const query = timeSearch.trim().toLowerCase();
    const matching = TIME_SLOTS.filter(
      (s) => !query || s.label.toLowerCase().includes(query) || s.value.includes(query),
    );
    const seen = new Set<string>();
    return [typed, picked, ...matching].filter((s): s is { value: string; label: string } => {
      if (!s || seen.has(s.value)) return false;
      seen.add(s.value);
      return true;
    });
  }, [timeSearch, values.time]);

  const selectedPlatforms = values.accounts.map((id) => byId.get(id)?.platform).filter((p): p is string => !!p);
  const showTitle = selectedPlatforms.some((p) => p in TITLE_PLATFORMS || OPTIONAL_TITLE_PLATFORMS.includes(p));
  const showDescription = selectedPlatforms.some((p) => DESCRIPTION_PLATFORMS.includes(p));
  const authError = error && isAuthError(error);

  return (
    <Form
      isLoading={isLoading || submitting}
      actions={
        <ActionPanel>
          {authError ? (
            // A rejected key blocks everything, so fixing it is the main action.
            <>
              <Action title="Change API Key" icon={Icon.Key} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser title="Get an API Key" icon={Icon.Globe} url={APP_LINKS.apiSettings()} />
            </>
          ) : (
            <>
              <Action.SubmitForm
                title={SUBMIT_LABEL[values.when].title}
                icon={SUBMIT_LABEL[values.when].icon}
                // The accounts live in form state, not in a Raycast field, so submit the state.
                onSubmit={() => handleSubmit(values)}
              />
              {values.when === WHEN.Draft ? null : (
                <Action.SubmitForm
                  title="Save as Draft"
                  icon={Icon.SaveDocument}
                  shortcut={Keyboard.Shortcut.Common.Save}
                  onSubmit={() => handleSubmit({ ...values, when: WHEN.Draft })}
                />
              )}
            </>
          )}
          {postable.length > 0 ? (
            <ActionPanel.Section>
              <Action
                title="Select All Accounts"
                icon={Icon.CheckCircle}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "a" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "a" },
                }}
                onAction={() => setAccounts(postable.map((c) => c.id))}
              />
              {values.accounts.length > 0 ? (
                <Action
                  title="Clear Accounts"
                  icon={Icon.XMarkCircle}
                  shortcut={Keyboard.Shortcut.Common.RemoveAll}
                  onAction={() => setAccounts([])}
                />
              ) : null}
            </ActionPanel.Section>
          ) : null}
          {broken.length > 0 ? (
            <Action.OpenInBrowser
              title="Reconnect Accounts"
              icon={Icon.Plug}
              // One broken account: go straight to its reconnect flow.
              url={(broken.length === 1 && broken[0].reconnect_url) || APP_LINKS.connections()}
            />
          ) : null}
          <Action.OpenInBrowser title="Connect More Accounts" url={APP_LINKS.connections()} />
          <Action.OpenInBrowser title="Open ShortSync" url={APP_LINKS.dashboard()} />
          {authError ? null : (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
        </ActionPanel>
      }
    >
      {error ? <Form.Description title={describeError(error).title} text={describeError(error).message} /> : null}
      {noWorkspaces ? <Form.Description title={NO_WORKSPACES.title} text={NO_WORKSPACES.message} /> : null}

      {ws.isOrgKey && ws.workspaces.length > 0 ? (
        <Form.Dropdown
          id="workspace"
          title="Workspace"
          value={workspaceId}
          onChange={(id) => {
            if (id === workspaceId) return;
            // Accounts belong to one workspace, so a switch clears the pick.
            setValue("accounts", []);
            void ws.setWorkspaceId(id);
          }}
        >
          {ws.workspaces.map((w) => (
            <Form.Dropdown.Item key={w.id} value={w.id} title={w.name} icon={Icon.TwoPeople} />
          ))}
        </Form.Dropdown>
      ) : null}

      {/* One checkbox per account: Raycast's TagPicker closes after every pick,
          so choosing several accounts meant reopening it each time. */}
      {postable.length > 1 ? (
        <Form.Checkbox
          id="allAccounts"
          title="Accounts"
          label={`All ${postable.length} accounts`}
          storeValue={false}
          error={itemProps.accounts.error}
          value={postable.every((c) => values.accounts.includes(c.id))}
          onChange={(checked) => setAccounts(checked ? postable.map((c) => c.id) : [])}
        />
      ) : null}
      {postable.map((c, i) => (
        <Form.Checkbox
          key={c.id}
          id={`account-${c.id}`}
          title={i === 0 && postable.length === 1 ? "Accounts" : undefined}
          label={connectionLabel(c)}
          storeValue={false}
          error={i === 0 && postable.length === 1 ? itemProps.accounts.error : undefined}
          value={values.accounts.includes(c.id)}
          onChange={(checked) =>
            setAccounts(checked ? [...values.accounts, c.id] : values.accounts.filter((id) => id !== c.id))
          }
        />
      ))}
      {!isLoading && !error && !noWorkspaces && postable.length === 0 ? (
        <Form.Description text="No connected accounts yet. Connect one in ShortSync (Cmd/Ctrl + K, Connect More Accounts)." />
      ) : null}
      {broken.length > 0 ? (
        <>
          {broken.map((c) => (
            <Form.Description
              key={c.id}
              title={platformName(c.platform)}
              text={`${c.display_name || "This account"} needs reconnecting before you can post there.`}
            />
          ))}
          <Form.Description text="To reconnect, press Cmd/Ctrl + K and choose Reconnect Accounts." />
        </>
      ) : null}

      <Form.TextArea
        {...itemProps.caption}
        title="Caption"
        placeholder="What do you want to share?"
        enableMarkdown={false}
      />
      {showTitle ? (
        <Form.TextField
          {...itemProps.title}
          title="Title"
          placeholder="Defaults to the caption's first line"
          info="Used by YouTube, Reddit, Pinterest, Tumblr, WordPress, Ghost and Blogger."
        />
      ) : null}
      {showDescription ? (
        <Form.TextArea
          {...itemProps.description}
          title="Description"
          placeholder="Defaults to the caption"
          enableMarkdown={false}
          info="The longer text on YouTube, Pinterest and Reddit, and the post body on Tumblr, WordPress, Ghost and Blogger. Other platforms post the caption."
        />
      ) : null}

      <Form.FilePicker
        {...itemProps.media}
        title="Image or Video"
        info={`Optional. ${SUPPORTED_EXTENSIONS.map((e) => e.slice(1)).join(", ")}. Videos up to 2 GB, images up to 20 MB.`}
        allowMultipleSelection={false}
        canChooseDirectories={false}
        canChooseFiles
      />

      <Form.Separator />

      <Form.Dropdown {...itemProps.when} title="When">
        <Form.Dropdown.Item value={WHEN.Now} title="Publish now" icon={Icon.Upload} />
        <Form.Dropdown.Item value={WHEN.Schedule} title="Schedule" icon={Icon.Calendar} />
        <Form.Dropdown.Item value={WHEN.Draft} title="Save as draft" icon={Icon.SaveDocument} />
      </Form.Dropdown>
      {values.when === WHEN.Schedule ? (
        <>
          <Form.DatePicker
            {...itemProps.scheduledFor}
            title="Date"
            type={Form.DatePicker.Type.Date}
            min={startOfToday()}
          />
          <Form.Dropdown
            {...itemProps.time}
            title="Time"
            info="Your local time. Pick one or type any time, like 13:02 or 1:02 pm."
            // Own filtering, so a typed time that isn't a 15-minute slot shows up as a choice.
            filtering={false}
            onSearchTextChange={setTimeSearch}
          >
            {timeOptions.map((slot) => (
              <Form.Dropdown.Item key={slot.value} value={slot.value} title={slot.label} />
            ))}
          </Form.Dropdown>
        </>
      ) : null}
    </Form>
  );
}

function buildTarget(connection: Connection, caption: string, title: string, description: string): PostTarget {
  const target: PostTarget = { connection_id: connection.id };
  const titleLimit = TITLE_PLATFORMS[connection.platform as Platform];
  if (titleLimit) {
    target.title = (title || firstLine(caption)).slice(0, titleLimit);
  } else if (title && OPTIONAL_TITLE_PLATFORMS.includes(connection.platform)) {
    target.title = title;
  }
  // An empty description leaves the platform on the caption, as before.
  if (description && DESCRIPTION_PLATFORMS.includes(connection.platform)) {
    target.description = description;
  } else if (CAPTION_AS_DESCRIPTION_PLATFORMS.includes(connection.platform)) {
    target.description = caption;
  }
  return target;
}

function listNames(platforms: string[]): string {
  const names = Array.from(new Set(platforms.map(platformName)));
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function failureSummary(
  failed: { connection_id: string; error: { message?: string } | null }[],
  byId: Map<string, Connection>,
) {
  const first = failed[0];
  if (!first) return "";
  const connection = byId.get(first.connection_id);
  const where = connection ? `${platformName(connection.platform)}: ` : "";
  return `${where}${first.error?.message ?? "Unknown error"}`;
}
