import { statSync } from "node:fs";
import { open, showToast, Toast } from "@raycast/api";
import { Effect, Result } from "effect";
import { parseTags } from "teak-sdk";
import {
  type CreateCardInput,
  createCard,
  getRecoveryHint,
  getUserFacingErrorMessage,
  MAX_UPLOAD_BYTES,
  type QuickSaveResponse,
  RaycastApiError,
  saveFileCard,
} from "./api";
import { isHttpUrl } from "./cardDetailModel";
import { getTeakCardUrl } from "./constants";
import { teakAccessToken } from "./oauth";

export const parseCaptureExtras = (extras: {
  notes?: string;
  tags?: string;
}): Pick<CreateCardInput, "notes" | "tags"> => {
  const tags = parseTags(extras.tags);
  const notes = extras.notes?.trim();
  return {
    ...(tags?.length ? { tags } : {}),
    ...(notes ? { notes } : {}),
  };
};

const URL_INLINE_PATTERN = /(https?:\/\/[^\s]+)/i;

export const ensureCredentialsForNoViewCommand = Effect.gen(function* () {
  const outcome = yield* Effect.result(teakAccessToken);
  if (Result.isFailure(outcome)) {
    const error = outcome.failure;
    yield* Effect.promise(() =>
      showToast({
        title: "Unable to reach Teak",
        message: getUserFacingErrorMessage(error),
        style: Toast.Style.Failure,
      }),
    );
    return false;
  }
  if (outcome.success) {
    return true;
  }

  yield* Effect.promise(() =>
    showToast({
      message:
        "Open the Search or Quick Save command to sign in with your browser, then run this command again.",
      style: Toast.Style.Failure,
      title: "Sign in to Teak",
    }),
  );
  return false;
});

export const extractFirstHttpUrl = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  // `new URL` encodes spaces, so a whole sentence would pass as one link.
  if (!/\s/.test(trimmed) && isHttpUrl(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(URL_INLINE_PATTERN);
  if (!match?.[1]) {
    return null;
  }

  return isHttpUrl(match[1]) ? match[1] : null;
};

const failureMessage = (error: unknown): string => {
  const hint = getRecoveryHint(error);
  return hint
    ? `${getUserFacingErrorMessage(error)} ${hint}`
    : getUserFacingErrorMessage(error);
};

/** Accepts a plain path or a file:// URL, as Raycast's clipboard returns. */
export const toLocalPath = (value: string): string =>
  value.startsWith("file://")
    ? decodeURIComponent(new URL(value).pathname)
    : value;

export const uploadRejection = (path: string): string | null => {
  const read = Result.try(() => statSync(path));
  if (Result.isFailure(read)) {
    return "Teak couldn't read this file.";
  }
  const stats = read.success;
  if (!stats.isFile()) {
    return "Folders can't be saved. Select files instead.";
  }
  return stats.size <= MAX_UPLOAD_BYTES
    ? null
    : "Files over 100 MB can't be saved.";
};

export const isUploadableFile = (path: string): boolean =>
  uploadRejection(path) === null;

const SKIPPED_FILES_NOTE =
  "skipped: folders, files over 100 MB and unreadable files can't be saved.";

const isAccountChange = (error: unknown) =>
  error instanceof RaycastApiError && error.code === "ACCOUNT_CHANGED";

export const saveFilesWithFeedback = (
  paths: string[],
  source: string,
  options: { skipped?: number } = {},
) =>
  Effect.gen(function* () {
    const skippedNote = options.skipped
      ? `${options.skipped} ${SKIPPED_FILES_NOTE}`
      : undefined;
    const noun = paths.length === 1 ? "file" : `${paths.length} files`;
    const toast = yield* Effect.promise(() =>
      showToast({
        style: Toast.Style.Animated,
        title: `Uploading ${noun}…`,
      }),
    );
    const saved: QuickSaveResponse[] = [];
    let lastError: unknown;
    for (const [index, path] of paths.entries()) {
      if (paths.length > 1) {
        toast.message = `${index + 1} of ${paths.length}`;
      }
      const outcome = yield* Effect.result(saveFileCard(path, { source }));
      if (Result.isSuccess(outcome)) {
        saved.push(outcome.success);
      } else {
        lastError = outcome.failure;
        // The rest were picked for the account that is gone.
        if (isAccountChange(lastError)) {
          break;
        }
      }
    }
    toast.message = undefined;
    if (saved.length === 0) {
      toast.style = Toast.Style.Failure;
      toast.title = "Upload failed";
      toast.message = failureMessage(lastError);
      return saved;
    }
    toast.style = Toast.Style.Success;
    toast.title =
      saved.length === paths.length
        ? `Saved ${noun} to Teak`
        : `Saved ${saved.length} of ${paths.length} files`;
    const notes = [
      isAccountChange(lastError)
        ? "Your Teak account changed, so the rest weren't uploaded."
        : undefined,
      lastError && !isAccountChange(lastError)
        ? failureMessage(lastError)
        : undefined,
      skippedNote,
    ].filter(Boolean);
    if (notes.length > 0) {
      toast.message = notes.join(" ");
    }
    const first = saved[0];
    toast.primaryAction = {
      onAction: () => {
        void open(first?.appUrl ?? getTeakCardUrl(first?.cardId ?? ""));
      },
      title: saved.length === 1 ? "Open Card" : "Open First Card",
    };
    return saved;
  });

export const savedToastText = (
  result: Pick<QuickSaveResponse, "resaved" | "wasArchived">,
): { message?: string; title: string } => {
  if (!result.resaved) {
    return { title: "Saved to Teak" };
  }
  return {
    message: result.wasArchived
      ? "Moved back from Archive"
      : "Moved to the top",
    title: "Already saved",
  };
};

export const saveCardWithFeedback = (
  input: CreateCardInput,
  options: {
    loadingTitle: string;
  },
) =>
  Effect.gen(function* () {
    const toast = yield* Effect.promise(() =>
      showToast({
        style: Toast.Style.Animated,
        title: options.loadingTitle,
      }),
    );

    const outcome = yield* Effect.result(createCard(input));
    if (Result.isSuccess(outcome)) {
      const result = outcome.success;

      const appUrl = result.appUrl;
      if (appUrl) {
        toast.primaryAction = {
          onAction: () => {
            void open(appUrl);
          },
          title: "Open Card",
        };
      }

      const sourceUrl = result.card?.url;
      if (sourceUrl) {
        toast.secondaryAction = {
          onAction: () => {
            void open(sourceUrl);
          },
          title: "Open Source URL",
        };
      }

      const { message, title } = savedToastText(result);
      toast.style = Toast.Style.Success;
      toast.title = title;
      toast.message = message;

      return result;
    }
    const error = outcome.failure;
    toast.style = Toast.Style.Failure;
    toast.title = "Save failed";
    toast.message = failureMessage(error);
    // Rethrowing would let Raycast replace this toast with its own error.
    return null;
  });
