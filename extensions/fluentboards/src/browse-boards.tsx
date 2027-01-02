import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { deleteBoard, listBoards } from "./api/boards";
import { getBoardPortalUrl } from "./api/client";
import { Board } from "./api/types";
import { tr } from "./utils/i18n";
import { BoardForm } from "./views/BoardForm";
import { BoardTasksView } from "./views/BoardTasksView";

export default function Command() {
  const {
    data: boards = [],
    isLoading,
    revalidate,
  } = useCachedPromise(async () => listBoards(), []);

  async function handleDelete(board: Board) {
    if (
      await confirmAlert({
        title: tr(`Delete "${board.title}"?`, `删除看板「${board.title}」？`),
        message: tr(
          "This will permanently delete the board and all its tasks.",
          "此操作将永久删除该看板及其所有任务。",
        ),
        primaryAction: {
          title: tr("Delete", "删除"),
          style: Alert.ActionStyle.Destructive,
        },
      })
    ) {
      try {
        await deleteBoard(board.id);
        await showToast({
          style: Toast.Style.Success,
          title: tr("Board deleted", "看板已删除"),
        });
        revalidate();
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: tr("Failed to delete board", "删除看板失败"),
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={tr(
        "Search FluentBoards projects…",
        "搜索 FluentBoards 看板…",
      )}
    >
      {boards.map((board) => (
        <List.Item
          key={board.id}
          title={board.title}
          subtitle={board.description ?? undefined}
          icon={{
            source: Icon.AppWindowGrid2x2,
            tintColor:
              (typeof board.background === "object" &&
                board.background?.color) ||
              Color.Blue,
          }}
          accessories={[
            { tag: board.type },
            ...(board.isUserOnlyViewer
              ? [{ text: tr("Viewer Only", "仅查看") }]
              : []),
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title={tr("Open Board Tasks", "打开看板任务")}
                icon={Icon.List}
                target={<BoardTasksView board={board} />}
              />
              <Action.OpenInBrowser
                title={tr("Open Board in Browser", "在浏览器打开看板")}
                url={getBoardPortalUrl(board.id)}
              />
              <ActionPanel.Section title={tr("Manage", "管理")}>
                <Action.Push
                  title={tr("Create New Board", "新建看板")}
                  icon={Icon.Plus}
                  shortcut={{ modifiers: ["cmd"], key: "n" }}
                  target={<BoardForm onSuccess={revalidate} />}
                />
                <Action.Push
                  title={tr("Edit Board", "编辑看板")}
                  icon={Icon.Pencil}
                  shortcut={{ modifiers: ["cmd"], key: "e" }}
                  target={<BoardForm board={board} onSuccess={revalidate} />}
                />
                <Action
                  title={tr("Delete Board", "删除看板")}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => handleDelete(board)}
                />
              </ActionPanel.Section>
              <Action
                title={tr("Refresh", "刷新")}
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
