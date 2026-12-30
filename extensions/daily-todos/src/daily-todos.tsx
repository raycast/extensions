import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { AddCommentForm, AddTodoForm, EditTodoForm } from "./forms";
import { addComment, addTodo, deleteComment, deleteTodo, loadTodos, renameTodo, setCompleted } from "./storage";
import { dayKey, historyView, rolledOverDays, Todo, todayView } from "./todos";

const COMMENT_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "m" },
  Windows: { modifiers: ["ctrl"], key: "m" },
};
const DETAIL_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "i" },
  Windows: { modifiers: ["ctrl"], key: "i" },
};

export default function Command() {
  const [todos, setTodos] = useState<Todo[]>();
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [view, setView] = useState("today");
  const [searchText, setSearchText] = useState("");
  const [showDetail, setShowDetail] = useState(false);

  /** Runs a storage call, shows its result, and reports whether it worked. */
  async function run(action: Promise<Todo[]>, success?: string): Promise<boolean> {
    try {
      setTodos(await action);
      if (success) await showToast({ style: Toast.Style.Success, title: success });
      return true;
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Something went wrong", message: String(error) });
      return false;
    }
  }

  useEffect(() => {
    loadTodos().then(setTodos, async (error) => {
      setTodos([]);
      await showToast({ style: Toast.Style.Failure, title: "Could not load todos", message: String(error) });
    });
    // Keeps the list right if it is left open past midnight.
    const timer = setInterval(() => setToday(dayKey(new Date())), 30_000);
    return () => clearInterval(timer);
  }, []);

  const addAction = (
    <Action.Push
      title="Add Todo"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AddTodoForm onSubmit={(title, comment) => run(addTodo(title, comment), "Todo added")} />}
    />
  );

  async function confirmDelete(todo: Todo) {
    const confirmed = await confirmAlert({
      title: "Delete this todo?",
      message: todo.title,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await run(deleteTodo(todo.id), "Todo deleted");
  }

  function renderItem(todo: Todo) {
    const done = Boolean(todo.completedAt);
    const carried = rolledOverDays(todo, today);
    const lastComment = todo.comments[todo.comments.length - 1];

    const accessories: List.Item.Accessory[] = [];
    if (todo.comments.length > 0) {
      accessories.push({ icon: Icon.SpeechBubble, text: String(todo.comments.length), tooltip: "Comments" });
    }
    if (carried > 0) {
      accessories.push({
        tag: { value: `${carried}d`, color: carried >= 3 ? Color.Red : Color.Orange },
        tooltip: `Rolled over from ${formatDay(todo.day)}`,
      });
    }

    return (
      <List.Item
        key={todo.id}
        id={todo.id}
        title={todo.title}
        subtitle={showDetail ? undefined : lastComment?.text.replace(/\s+/g, " ")}
        icon={done ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
        accessories={accessories}
        detail={<List.Item.Detail markdown={detailMarkdown(todo)} />}
        actions={
          <ActionPanel>
            <Action
              title={done ? "Mark as Not Done" : "Mark as Done"}
              icon={done ? Icon.Circle : Icon.CheckCircle}
              onAction={() => run(setCompleted(todo.id, !done), done ? "Moved back to today" : "Done")}
            />
            <Action.Push
              title="Add Comment"
              icon={Icon.SpeechBubble}
              shortcut={COMMENT_SHORTCUT}
              target={
                <AddCommentForm todo={todo} onSubmit={(text) => run(addComment(todo.id, text), "Comment added")} />
              }
            />
            <Action
              title={showDetail ? "Hide Comments" : "Show Comments"}
              icon={Icon.Sidebar}
              shortcut={DETAIL_SHORTCUT}
              onAction={() => setShowDetail(!showDetail)}
            />
            <ActionPanel.Section>
              {addAction}
              <Action.Push
                title="Edit Todo"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <EditTodoForm todo={todo} onSubmit={(title) => run(renameTodo(todo.id, title), "Todo saved")} />
                }
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {todo.comments.length > 0 && (
                <ActionPanel.Submenu title="Delete Comment…" icon={Icon.Trash}>
                  {todo.comments.map((comment) => (
                    <Action
                      key={comment.id}
                      title={comment.text.replace(/\s+/g, " ").slice(0, 60)}
                      style={Action.Style.Destructive}
                      onAction={() => run(deleteComment(todo.id, comment.id), "Comment deleted")}
                    />
                  ))}
                </ActionPanel.Submenu>
              )}
              <Action
                title="Delete Todo"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => confirmDelete(todo)}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const all = todos ?? [];
  const current = todayView(all, today);
  const history = historyView(all, today);
  const typed = searchText.trim();
  const isEmpty =
    view === "today"
      ? current.rolledOver.length + current.added.length + current.done.length === 0
      : history.length === 0;

  return (
    <List
      isLoading={todos === undefined}
      isShowingDetail={showDetail && !isEmpty}
      filtering={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search, or type a new todo"
      searchBarAccessory={
        <List.Dropdown tooltip="View" value={view} onChange={setView}>
          <List.Dropdown.Item title="Today" value="today" icon={Icon.Calendar} />
          <List.Dropdown.Item title="History" value="history" icon={Icon.Clock} />
        </List.Dropdown>
      }
    >
      {todos !== undefined && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={typed ? `Add “${typed}”` : view === "today" ? "Nothing to do today" : "No completed todos yet"}
          description={typed ? "Press Enter to add it to today" : "Type a todo and press Enter to add it"}
          actions={
            <ActionPanel>
              {typed && (
                <Action
                  title="Add to Today"
                  icon={Icon.Plus}
                  onAction={async () => {
                    if (await run(addTodo(typed), "Todo added")) {
                      setSearchText("");
                      setView("today");
                    }
                  }}
                />
              )}
              {addAction}
            </ActionPanel>
          }
        />
      )}
      {view === "today" ? (
        <>
          <List.Section title="Rolled Over" subtitle={String(current.rolledOver.length)}>
            {current.rolledOver.map(renderItem)}
          </List.Section>
          <List.Section title="Today" subtitle={String(current.added.length)}>
            {current.added.map(renderItem)}
          </List.Section>
          <List.Section title="Done Today" subtitle={String(current.done.length)}>
            {current.done.map(renderItem)}
          </List.Section>
        </>
      ) : (
        history.map((group) => (
          <List.Section key={group.day} title={formatDay(group.day)} subtitle={String(group.todos.length)}>
            {group.todos.map(renderItem)}
          </List.Section>
        ))
      )}
    </List>
  );
}

function formatDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function detailMarkdown(todo: Todo): string {
  const comments = todo.comments.map((c) => {
    const when = new Date(c.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    return `**${when}**\n\n${c.text}`;
  });
  return [
    `### ${todo.title}`,
    `Added ${formatDay(todo.day)}`,
    "---",
    comments.length > 0 ? comments.join("\n\n---\n\n") : "No comments yet",
  ].join("\n\n");
}
