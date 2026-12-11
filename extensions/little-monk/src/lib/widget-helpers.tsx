import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { PRICING_URL } from "./config";
import { openLittleMonk, type LittleMonkDestination } from "./links";
import type { SnapshotStatus } from "./use-snapshot";

export async function safeLaunchCommand(
  name: string,
  label?: string,
  context?: Record<string, unknown>,
): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: label ?? `Couldn't open ${name}` });
  }
}

export function OpenLittleMonkAction(props: {
  title: string;
  destination: LittleMonkDestination;
  useNativeApp: boolean;
  icon?: Icon;
}) {
  return (
    <Action
      title={props.title}
      icon={props.icon ?? (props.useNativeApp ? Icon.AppWindow : Icon.Globe)}
      onAction={async () => {
        try {
          await openLittleMonk(props.destination);
        } catch (error) {
          await showFailureToast(error, { title: "Couldn't open Little Monk" });
        }
      }}
    />
  );
}

export function WidgetAuthOrErrorActions(props: {
  status: Exclude<SnapshotStatus, "ready">;
  onSignIn: () => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  if (props.status === "signed_out") {
    return (
      <ActionPanel>
        <Action title="Sign in to Little Monk" icon={Icon.Person} onAction={props.onSignIn} />
      </ActionPanel>
    );
  }
  if (props.status === "pro_required") {
    return (
      <ActionPanel>
        <Action.OpenInBrowser title="View Little Monk Pro" url={PRICING_URL} icon={Icon.Star} />
        <Action title="Retry" icon={Icon.ArrowClockwise} onAction={props.onRefresh} />
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={props.onRefresh} />
      <Action title="Sign in Again" icon={Icon.Person} onAction={props.onSignIn} />
    </ActionPanel>
  );
}

export function widgetEmptyStateForStatus(
  status: SnapshotStatus,
  errorMessage: string | null,
  fallback: { title: string; subtitle: string },
) {
  if (status === "signed_out") {
    return <Widget.EmptyState title="Signed out" subtitle="Press Enter to sign in to Little Monk" />;
  }
  if (status === "pro_required") {
    return <Widget.EmptyState title="Little Monk Pro required" subtitle="Cloud sync and Raycast need Pro" />;
  }
  if (status === "error") {
    return (
      <Widget.EmptyState
        title="Couldn't load Little Monk"
        subtitle={errorMessage ?? "Check your connection and retry"}
      />
    );
  }
  return <Widget.EmptyState title={fallback.title} subtitle={fallback.subtitle} />;
}
