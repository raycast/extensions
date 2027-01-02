import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { Effect, Result } from "effect";
import { useState } from "react";
import {
  createSmartFolder,
  getRecoveryHint,
  getUserFacingErrorMessage,
  runTeak,
} from "../lib/api";
import { usePushedView } from "../lib/usePushedView";

interface SmartFolderFormProps {
  query: string;
}

export function SmartFolderForm({ query }: SmartFolderFormProps) {
  const { openedIn, pop } = usePushedView();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (values: { name: string }) =>
    runTeak(
      Effect.gen(function* () {
        const name = values.name.trim();
        if (!name || isSubmitting) {
          if (!name) {
            yield* Effect.promise(() =>
              showToast({
                message: "Name the folder to save it.",
                style: Toast.Style.Failure,
                title: "Name required",
              }),
            );
          }
          return;
        }
        setIsSubmitting(true);
        yield* Effect.gen(function* () {
          const toast = yield* Effect.promise(() =>
            showToast({
              style: Toast.Style.Animated,
              title: "Creating smart folder…",
            }),
          );
          const outcome = yield* Effect.result(
            createSmartFolder({ name, query }),
          );
          if (Result.isSuccess(outcome)) {
            toast.style = Toast.Style.Success;
            toast.title = "Smart folder created";
            toast.message = name;
            pop();
          } else {
            const error = outcome.failure;
            const hint = getRecoveryHint(error);
            toast.style = Toast.Style.Failure;
            toast.title = "Couldn't create the folder";
            toast.message = hint
              ? `${getUserFacingErrorMessage(error)} ${hint}`
              : getUserFacingErrorMessage(error);
          }
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              setIsSubmitting(false);
            }),
          ),
        );
      }),
      "interactive",
      openedIn,
    );

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Folder}
            onSubmit={handleSubmit}
            title={isSubmitting ? "Creating…" : "Create Smart Folder"}
          />
        </ActionPanel>
      }
      navigationTitle="Save as Smart Folder"
    >
      <Form.TextField id="name" placeholder="Reading list" title="Name" />
      <Form.Description text={query} title="Search" />
    </Form>
  );
}
