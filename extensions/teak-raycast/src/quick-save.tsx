import { useAtomValue } from "@effect/atom-react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { Effect, Result } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useRef, useState } from "react";
import { SignInDetail } from "./components/SignInDetail";
import { SignOutAction } from "./components/SignOutAction";
import {
  getRecoveryHint,
  getUserFacingErrorMessage,
  type QuickSaveResponse,
  quickSaveCard,
  RaycastApiError,
  runTeak,
} from "./lib/api";
import { parseCaptureExtras, savedToastText } from "./lib/capture";
import { useAccountText } from "./lib/useAccountText";
import { useTeakAuth } from "./lib/useTeakAuth";

interface FormValues {
  content: string;
  notes: string;
  tags: string;
}

const addSuccessActions = (toast: Toast, result: QuickSaveResponse) => {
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
};

const clipboardTextAtom = Atom.make(
  Effect.tryPromise(() => Clipboard.read()).pipe(
    Effect.map((clipboard) => (clipboard.file ? undefined : clipboard.text)),
    Effect.orElseSucceed(() => undefined),
  ),
);

export default function QuickSaveCommand() {
  const [content, setContent] = useAccountText();
  const [tags, setTags] = useAccountText();
  const [notes, setNotes] = useAccountText();
  const [isSaving, setIsSaving] = useState(false);
  // Set before the first await, so a second ⌘↵ can't save the card twice.
  const savingRef = useRef<boolean>(false);

  const {
    isAuthenticated,
    error: authError,
    isLoading: isCheckingAuth,
    refresh: refreshAuth,
  } = useTeakAuth();

  const clipboard = useAtomValue(clipboardTextAtom);
  const [prefilled, setPrefilled] = useState(false);
  if (!prefilled && AsyncResult.isSuccess(clipboard)) {
    setPrefilled(true);
    const clipboardText = clipboard.value;
    if (clipboardText?.trim()) {
      setContent((current) => (current.trim() ? current : clipboardText));
    }
  }

  const handleSubmit = (values: FormValues) =>
    runTeak(
      Effect.gen(function* () {
        if (savingRef.current) {
          return;
        }
        if (!values.content.trim()) {
          yield* Effect.promise(() =>
            showToast({
              message: "Enter text or a URL before saving.",
              style: Toast.Style.Failure,
              title: "Nothing to save",
            }),
          );
          return;
        }

        savingRef.current = true;
        setIsSaving(true);
        yield* Effect.gen(function* () {
          const toast = yield* Effect.promise(() =>
            showToast({
              style: Toast.Style.Animated,
              title: "Saving to Teak...",
            }),
          );

          const outcome = yield* Effect.result(
            quickSaveCard({
              content: values.content,
              source: "raycast_quick_save",
              ...parseCaptureExtras(values),
            }),
          );
          if (Result.isSuccess(outcome)) {
            const result = outcome.success;
            addSuccessActions(toast, result);
            const { message, title } = savedToastText(result);
            toast.style = Toast.Style.Success;
            toast.title = title;
            toast.message = message;

            // What was typed during the save is the next card's.
            setContent((now) => (now === values.content ? "" : now));
            setTags((now) => (now === values.tags ? "" : now));
            setNotes((now) => (now === values.notes ? "" : now));
          } else {
            const error = outcome.failure;
            toast.style = Toast.Style.Failure;
            toast.title = "Save failed";
            const hint = getRecoveryHint(error);
            toast.message = hint
              ? `${getUserFacingErrorMessage(error)} ${hint}`
              : getUserFacingErrorMessage(error);
            // The form is empty for the new account; the words aren't lost.
            if (
              error instanceof RaycastApiError &&
              error.code === "ACCOUNT_CHANGED"
            ) {
              toast.primaryAction = {
                onAction: () => {
                  void Clipboard.copy(
                    [values.content, values.notes, values.tags]
                      .map((text) => text.trim())
                      .filter(Boolean)
                      .join("\n\n"),
                  );
                },
                title: "Copy Draft",
              };
            }
          }
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              savingRef.current = false;
              setIsSaving(false);
            }),
          ),
        );
      }),
      "interactive",
    );

  if (isCheckingAuth) {
    return <Form isLoading navigationTitle="Quick Save to Teak" />;
  }

  if (!isAuthenticated) {
    return <SignInDetail error={authError} onSignedIn={refreshAuth} />;
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Plus}
            onSubmit={handleSubmit}
            title={isSaving ? "Saving..." : "Save to Teak"}
          />
          <SignOutAction onSignedOut={refreshAuth} />
        </ActionPanel>
      }
      isLoading={isSaving}
      navigationTitle="Quick Save to Teak"
    >
      <Form.TextArea
        id="content"
        onChange={setContent}
        placeholder="Paste or type text, links, or notes..."
        title="Content"
        value={content}
      />
      <Form.TextField
        id="tags"
        onChange={setTags}
        placeholder="design, research (optional)"
        title="Tags"
        value={tags}
      />
      <Form.TextArea
        id="notes"
        onChange={setNotes}
        placeholder="Add a note (optional)"
        title="Note"
        value={notes}
      />
    </Form>
  );
}
