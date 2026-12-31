import { Clipboard, Icon, showToast, Toast } from "@raycast/api";
import { Profile } from "@slack/web-api/dist/response/UsersProfileGetResponse";
import { DndInfoResponse } from "@slack/web-api/dist/response/DndInfoResponse";
import moment from "moment";
import pluralize from "pluralize";
import { SlackStatusPreset, SlackMutatePromise, SlackWorkspace } from "./types";
import { getEmojiForCode } from "./emojis";
import { describeSlackError } from "./workspaces";
import { ErrorCode, WebClient } from "@slack/web-api";

function isTomorrowOrAlmostTomorrow(date: moment.Moment) {
  // Slack treats "tomorrow" as 1 minute before midnight, hence this little hack
  return date.add(1, "minute").isSame(moment().add(1, "day"), "day");
}

function isToday(date: moment.Moment) {
  return date.isSame(new Date(), "day");
}

export function getTextForExpiration(expirationTimestamp: number) {
  const expirationDate = moment((expirationTimestamp *= 1000));

  if (moment().isAfter(expirationDate)) {
    return undefined;
  }

  const isTomorrow = isTomorrowOrAlmostTomorrow(expirationDate);
  if (isTomorrow) {
    return "Until tomorrow";
  } else if (!isToday(expirationDate)) {
    return `Until ${expirationDate.format("dddd, MMMM Do, HH:mm")}`;
  }

  const durationInSeconds = expirationDate.diff(moment(), "seconds");
  const duration = moment.duration(durationInSeconds, "seconds");

  const durationInDays = Math.floor(duration.asDays());
  const durationInHours = Math.floor(duration.subtract(durationInDays, "days").asHours());
  const durationInMinutes = Math.floor(duration.subtract(durationInHours, "hours").asMinutes());

  let relativeDuration = "";

  if (durationInHours > 0 && durationInMinutes > 0) {
    relativeDuration += durationInHours + "h " + durationInMinutes + "m ";
  } else if (durationInHours > 0) {
    relativeDuration = pluralize("hour", durationInHours, true);
  } else if (durationInMinutes > 0) {
    relativeDuration = pluralize("minute", durationInMinutes, true);
  } else {
    relativeDuration = "a minute";
  }

  return `Clears in ${relativeDuration}`;
}

export function showToastWithPromise<T>(
  promiseOrFn: Promise<T> | (() => Promise<T>),
  toasts: { loading: string; success: string | ((value: T) => Omit<Toast.Options, "style">); error?: string },
) {
  const promise = typeof promiseOrFn === "function" ? promiseOrFn() : promiseOrFn;

  showToast({ style: Toast.Style.Animated, title: toasts.loading });

  promise
    .then((p) => {
      if (typeof toasts.success === "function") {
        const toastOptions = toasts.success(p);
        showToast({ style: Toast.Style.Success, ...toastOptions });
      } else {
        showToast({ style: Toast.Style.Success, title: toasts.success });
      }
      return p;
    })
    .catch((e) => {
      showToast({
        style: Toast.Style.Failure,
        title: e instanceof WorkspaceUpdateError ? e.title : toasts.error ?? "Something went wrong",
        message: e instanceof Error ? e.message : undefined,
        primaryAction: {
          title: "Copy Logs",
          shortcut: { modifiers: ["cmd", "shift"], key: "c" },
          async onAction(toast) {
            await Clipboard.copy(e.stack ?? e.toString());
            await toast.hide();
          },
        },
      });
    });

  return promise;
}

export function getStatusIcon(profile: Profile | undefined) {
  if (!profile) {
    return undefined;
  }

  if (!profile.status_emoji) {
    return Icon.SpeechBubble;
  }

  return getEmojiForCode(profile.status_emoji);
}

export function getStatusTitle(profile: Profile | undefined) {
  if (!profile) {
    return "";
  }

  if (!profile.status_text) {
    return "No status";
  }

  return profile.status_text;
}

export function getStatusSubtitle(profile: Profile | undefined) {
  if (!profile) {
    return undefined;
  }

  if (!profile.status_expiration) {
    return undefined;
  }

  if (profile.status_expiration === 0) {
    return "Don't clear";
  }

  return getTextForExpiration(profile.status_expiration);
}

export function getStatusPausedNotifications(dnd: DndInfoResponse | undefined) {
  if (!dnd) {
    return undefined;
  }

  // dnd_enabled is always true if there's a DND schedule, whether currently DND or not.
  // snooze_enabled reflects whether notifications are snoozed independent of that schedule, e.g. by this plugin.
  return dnd.snooze_enabled;
}

/**
 * Ends a snooze set by this extension. Tokens without the DND permissions can't have one, so there's nothing to end
 * and the status update shouldn't fail because of it.
 */
export async function endSnooze(client: WebClient) {
  try {
    await client.dnd.endSnooze();
  } catch (error) {
    const isMissingScope =
      error instanceof Error &&
      "code" in error &&
      error.code === ErrorCode.PlatformError &&
      (error as { data?: { error?: string } }).data?.error === "missing_scope";
    if (!isMissingScope) {
      throw error;
    }
  }
}

export class WorkspaceUpdateError extends Error {
  title: string;

  constructor(failures: string[], total: number) {
    super(failures.join("\n"));
    this.name = "WorkspaceUpdateError";
    this.title = `${failures.length} of ${total} workspaces failed`;
  }
}

/**
 * Runs `update` for every workspace that receives status updates, in parallel.
 * A failure in one workspace doesn't stop the others; failures are reported together, naming each workspace.
 */
export async function updateWorkspaces({
  workspaces,
  mutate,
  update,
  optimisticUpdate,
}: {
  workspaces: SlackWorkspace[];
  mutate: SlackMutatePromise;
  update: (workspace: SlackWorkspace) => Promise<unknown>;
  optimisticUpdate: (workspace: SlackWorkspace) => Partial<Pick<SlackWorkspace, "profile" | "dnd">>;
}) {
  const targets = workspaces.filter((workspace) => workspace.enabled);
  if (targets.length === 0) {
    throw new Error("No workspace selected. Choose one in Manage Workspaces.");
  }

  const targetIds = new Set(targets.map((workspace) => workspace.id));
  let results: PromiseSettledResult<unknown>[] = [];

  await mutate(
    (async () => {
      results = await Promise.allSettled(targets.map((workspace) => update(workspace)));
    })(),
    {
      optimisticUpdate(data) {
        return {
          workspaces: (data?.workspaces ?? workspaces).map((workspace) =>
            targetIds.has(workspace.id) ? { ...workspace, ...optimisticUpdate(workspace) } : workspace,
          ),
        };
      },
    },
  );

  const failures = results.flatMap((result, index) =>
    result.status === "rejected" ? [{ workspace: targets[index], reason: result.reason }] : [],
  );

  if (failures.length > 0) {
    // With a single workspace, keep the original error so nothing changes for single-workspace users.
    if (workspaces.length === 1) {
      throw failures[0].reason;
    }
    throw new WorkspaceUpdateError(
      failures.map(({ workspace, reason }) => `${workspace.name}: ${describeSlackError(reason)}`),
      targets.length,
    );
  }

  return targets;
}

export function setStatusToPreset({
  workspaces,
  preset,
  mutate,
}: {
  workspaces: SlackWorkspace[];
  preset: SlackStatusPreset;
  mutate: SlackMutatePromise;
}) {
  return showToastWithPromise(
    async () => {
      await setStatusToValues({
        workspaces,
        mutate,
        duration: preset.defaultDuration,
        emojiCode: preset.emojiCode,
        statusText: preset.title,
        pauseNotifications: preset.pauseNotifications,
      });
    },
    {
      loading: "Setting status…",
      success: `Set status to ${preset.title}`,
      error: "Failed setting status",
    },
  );
}

export async function setStatusToValues({
  workspaces,
  mutate,
  duration,
  emojiCode,
  statusText,
  pauseNotifications,
}: {
  workspaces: SlackWorkspace[];
  mutate: SlackMutatePromise;
  duration: number;
  emojiCode: string;
  statusText: string;
  pauseNotifications: boolean;
}) {
  let expiration = 0;
  if (duration > 0) {
    const expirationDate = new Date();
    expirationDate.setMinutes(expirationDate.getMinutes() + duration);
    expiration = Math.floor(expirationDate.getTime() / 1000);
  }

  const profile: Profile = {
    status_emoji: emojiCode,
    status_text: statusText,
    status_expiration: expiration,
  };

  // "Don't clear" is represented as duration 0.
  // We can't set an indefinite duration via API, so we set a long value. The max allowed value is not documented.
  const longSnoozeHours = 12;
  const snoozeMinutes = duration || longSnoozeHours * 60;

  await updateWorkspaces({
    workspaces,
    mutate,
    update: ({ client }) =>
      Promise.all([
        client.users.profile.set({
          profile: JSON.stringify(profile),
        }),
        pauseNotifications
          ? client.dnd.setSnooze({ num_minutes: snoozeMinutes })
          : // Assumption: endSnooze ends a setSnooze without messing with any scheduled DND period, unlike endDnd.
            endSnooze(client),
      ]),
    optimisticUpdate: () => ({
      profile,
      dnd: {
        ok: true,
        snooze_enabled: pauseNotifications,
      },
    }),
  });
}
