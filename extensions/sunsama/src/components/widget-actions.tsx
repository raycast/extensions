import {
  Action,
  Color,
  Icon,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { MutatePromise } from "@raycast/utils";
import { AuthRequiredError, reportError, runWithToast } from "../lib/errors";
import { signIn } from "../lib/mcp";

/** Opens the full week list; widgets can't push views of their own. */
export function OpenWeekAction() {
  return (
    <Action
      title="View This Week"
      icon={Icon.Calendar}
      onAction={async () => {
        try {
          await launchCommand({
            name: "view-week",
            type: LaunchType.UserInitiated,
          });
        } catch (error) {
          await reportError(error, "Couldn't open View This Week");
        }
      }}
    />
  );
}

/** Reloads the card, and says so when that fails. */
export function RefreshAction({ refresh }: { refresh: () => unknown }) {
  return (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      onAction={async () => {
        // The hook hands a failure back instead of throwing it.
        const result = await refresh();
        if (result instanceof Error) {
          await reportError(result, "Failed to refresh");
        }
      }}
    />
  );
}

/**
 * Actions for the whole card: signing in when that's what is missing, since a
 * widget may only do so from an action, and otherwise the week and a refresh.
 */
export function WidgetActions({
  error,
  refresh,
}: {
  error: Error | undefined;
  refresh: () => unknown;
}) {
  if (error instanceof AuthRequiredError) {
    return (
      <Action
        title="Sign in to Sunsama"
        icon={Icon.Person}
        onAction={async () => {
          const ok = await runWithToast(
            {
              pending: "Signing in…",
              success: "Signed in",
              failure: "Failed to sign in",
            },
            signIn,
          );
          if (ok) await refresh();
        }}
      />
    );
  }
  return (
    <>
      <OpenWeekAction />
      <RefreshAction refresh={refresh} />
    </>
  );
}

/**
 * `mutate` for a widget, reloading only once a failed change is rolled back.
 * In the background the hook reloads first, so its rollback would put the old
 * items back over the fresh ones.
 */
export function reloadAfter<T>(
  mutate: MutatePromise<T>,
  revalidate: () => unknown,
): MutatePromise<T> {
  return async (update, options) => {
    try {
      return await mutate(update, { ...options, shouldRevalidateAfter: false });
    } finally {
      await revalidate();
    }
  };
}

/**
 * What a card may still show after a load. Signed out means nothing, so the
 * empty state can say so; any other failure keeps the last items, which
 * `staleAccessories` then marks.
 */
export function shownItems<T>(items: T[] | undefined, error?: Error): T[] {
  return error instanceof AuthRequiredError ? [] : (items ?? []);
}

/** Marks a row left over from before a refresh failed. */
export function staleAccessories(error?: Error): Widget.Accessory[] {
  if (!error) return [];
  return [
    {
      icon: { source: Icon.Warning, tintColor: Color.Orange },
      tooltip: "Couldn't refresh, so this may be out of date",
    },
  ];
}

/** The empty card's text, which also has to explain a failed load. */
export function emptyText(
  error: Error | undefined,
  title: string,
): { title: string; subtitle?: string } {
  if (error instanceof AuthRequiredError) {
    return { title: "Signed out", subtitle: "Sign in to see your week" };
  }
  if (error) return { title: "Couldn't load", subtitle: error.message };
  return { title };
}
