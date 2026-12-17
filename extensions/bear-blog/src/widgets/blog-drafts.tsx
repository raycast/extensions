import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { bear } from "../connection";
import { browsePosts, WidgetActions } from "../widget-actions";

export default function BlogDrafts() {
  const { data, error, isLoading, revalidate } = usePromise(
    () => bear().posts(1, "draft"),
    [],
    {
      // Widgets can only show a toast from a user action.
      onError: () => {},
    },
  );
  const drafts = error ? [] : (data?.posts.slice(0, 12) ?? []);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <WidgetActions error={error} onRefresh={revalidate}>
          {drafts.length > 0 && (
            <Action
              title="Browse Drafts"
              icon={Icon.List}
              onAction={() => browsePosts({ filter: "draft" })}
            />
          )}
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        title={error ? "Could Not Load Drafts" : "No Drafts on Bear Blog"}
      />
      {drafts.map(({ uid, title, is_page }) => (
        <Widget.List.Item
          key={uid}
          id={uid}
          title={title}
          icon={is_page ? Icon.Document : Icon.Pencil}
          actions={
            <ActionPanel>
              <Action
                title="Edit Draft"
                icon={Icon.Pencil}
                onAction={() => browsePosts({ filter: "draft", editUid: uid })}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
