import { Action, Alert, confirmAlert, Icon, useNavigation } from "@raycast/api";
import { LinkView } from "./LinkView";

/**
 * Links this Mac again behind a confirmation: a linked device can't remove itself, so the old entry
 * stays on the phone until it is removed there.
 */
export function RelinkAction({ signalCli, onLinked }: { signalCli: string; onLinked?: () => void }) {
  const { push } = useNavigation();
  return (
    <Action
      title="Link Again…"
      icon={Icon.Mobile}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "Link this Mac again?",
          message:
            'You\'ll scan a new QR code, and your phone gets a new linked device. Remove the old "Raycast" entry ' +
            "under Signal → Settings → Linked devices afterwards: this Mac can't remove it itself.",
          primaryAction: { title: "Show QR Code", style: Alert.ActionStyle.Destructive },
        });
        if (confirmed) push(<LinkView signalCli={signalCli} onLinked={onLinked} />);
      }}
    />
  );
}
