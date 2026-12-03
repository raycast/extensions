import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { withToast } from "./lib/actions";
import { parseLocal, relativeDay } from "./lib/dates";
import { listIcon, pluralize } from "./lib/format";
import { privateFeaturesEnabled, remctl } from "./lib/remctl";
import { mutate, useSnapshot } from "./lib/store";
import type { Reminder } from "./lib/types";
import { FailureEmptyView } from "./components/LoadFailure";
import { withRemctl } from "./components/SetupScreen";

type Deleted = Reminder & { restoreId: number; subtasks?: Reminder[] };
type Page = { items: Deleted[]; total: number; hasMore: boolean; nextOffset: number | null };

/** Apple's Recently Deleted view. Restoring needs a destination list in the same account. */
function Command() {
  const { snapshot } = useSnapshot();
  const lists = (snapshot?.lists ?? []).filter((list) => !list.isGroup);
  // useCachedPromise shows its own failure toast; the empty view carries the error too.
  const { data, isLoading, error, revalidate, pagination } = useCachedPromise(
    () => async (options: { page: number }) => {
      const page = await remctl<Page>(["deleted", "--limit", "50", "--offset", String(options.page * 50)]);
      return { data: page.items, hasMore: page.hasMore };
    },
    [],
    { keepPreviousData: true },
  );
  const canRestore = privateFeaturesEnabled();

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Search deleted reminders">
      {error ? (
        <FailureEmptyView error={error} title="Couldn't load Recently Deleted" onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={{ source: Icon.Trash, tintColor: Color.SecondaryText }} title="Nothing to recover" />
      )}
      {(data ?? []).map((item) => (
        <List.Item
          key={item.restoreId}
          icon={{ source: Icon.Trash, tintColor: Color.SecondaryText }}
          title={item.title}
          subtitle={item.subtasks?.length ? pluralize(item.subtasks.length, "subtask") : undefined}
          accessories={[
            ...(item.dueDate ? [{ text: relativeDay(parseLocal(item.dueDate)!), icon: Icon.Calendar }] : []),
            ...(item.createdDate ? [{ date: parseLocal(item.createdDate), tooltip: "Created" }] : []),
          ]}
          actions={
            <ActionPanel>
              {canRestore ? (
                <ActionPanel.Submenu title="Restore to List" icon={Icon.ArrowCounterClockwise}>
                  {lists.map((list) => (
                    <Action
                      key={list.id}
                      title={list.title}
                      icon={listIcon(list)}
                      onAction={() =>
                        withToast(
                          { progress: "Restoring…", success: `Restored “${item.title}” to ${list.title}` },
                          async () => {
                            await mutate(() =>
                              remctl(["restore", String(item.restoreId), "--list-id", String(list.id), "--private"]),
                            );
                            revalidate();
                          },
                        )
                      }
                    />
                  ))}
                </ActionPanel.Submenu>
              ) : null}
              <Action.CopyToClipboard
                title="Copy Title"
                content={item.title}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default withRemctl(Command);
