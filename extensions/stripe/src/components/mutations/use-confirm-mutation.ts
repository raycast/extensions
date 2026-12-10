import { Alert, confirmAlert, Icon, Image } from "@raycast/api";
import { useCallback } from "react";
import { useProfileContext } from "@src/hooks/use-profile-context";
import { formatMutationMessage, formatMutationTitle } from "@src/lib/mutation-summary";
import { showReadOnlyToast } from "@src/components/mutations/read-only";

export type ConfirmMutationOptions = {
  /** Question shown as the title, e.g. "Refund Payment?". Prefixed with [Live] or [Test]. */
  title: string;
  /** Lines with the exact amount, customer and ids the action touches. */
  details: Array<string | null | undefined | false>;
  /** Title of the destructive button, e.g. "Refund $12.50". */
  primaryActionTitle: string;
  icon?: Image.ImageLike;
  /** Live-mode warning line; null to omit it (e.g. for actions that do not move money). */
  liveWarning?: string | null;
};

/**
 * Confirmation for any action that changes Stripe data. The dialog always names the active profile and the
 * environment, so the user sees which account a refund, cancellation or create call hits.
 *
 * On a read-only profile it never asks: it shows a failure toast and resolves `false`, so a write that slipped past
 * the hidden actions still cannot run.
 */
export const useConfirmMutation = () => {
  const { activeProfile, activeEnvironment, isReadOnly } = useProfileContext();
  const profileName = activeProfile?.name;

  return useCallback(
    async ({
      title,
      details,
      primaryActionTitle,
      icon = Icon.ExclamationMark,
      liveWarning,
    }: ConfirmMutationOptions): Promise<boolean> => {
      if (isReadOnly) {
        await showReadOnlyToast(profileName);
        return false;
      }
      return confirmAlert({
        title: formatMutationTitle(title, activeEnvironment),
        message: formatMutationMessage({ title, details, profileName, environment: activeEnvironment, liveWarning }),
        icon,
        primaryAction: { title: primaryActionTitle, style: Alert.ActionStyle.Destructive },
      });
    },
    [profileName, activeEnvironment, isReadOnly],
  );
};
