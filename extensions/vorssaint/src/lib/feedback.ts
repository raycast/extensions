import { open, showToast, Toast } from "@raycast/api";
import { IssueGuidance, openVorssaint, SetupError } from "./setup";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Carries out the fix a setup problem suggests. */
export async function followGuidance(guidance: IssueGuidance): Promise<void> {
  if (guidance.actionTarget === "app") {
    await openVorssaint();
  } else {
    await open(guidance.actionTarget);
  }
}

/**
 * Failure toast. A setup problem gets its own title and an action that takes
 * the user to the fix.
 */
export async function showFailure(
  title: string,
  error: unknown,
): Promise<void> {
  if (error instanceof SetupError) {
    const { guidance } = error;
    await showToast({
      style: Toast.Style.Failure,
      title: guidance.title,
      message: guidance.description,
      primaryAction: {
        title: guidance.actionTitle,
        onAction: async () => {
          try {
            await followGuidance(guidance);
          } catch (actionError) {
            await showToast({
              style: Toast.Style.Failure,
              title: `Could Not ${guidance.actionTitle}`,
              message: errorMessage(actionError),
            });
          }
        },
      },
    });
    return;
  }
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: errorMessage(error),
  });
}
