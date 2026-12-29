import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { listBoardMembers } from "../api/extras";
import {
  cloneSubtask,
  CommentImage,
  createSubtask,
  createSubtaskGroup,
  createTaskComment,
  deleteSubtask,
  deleteSubtaskGroup,
  deleteTaskComment,
  getTaskCustomFieldValues,
  listBoardCustomFields,
  listSubtaskGroups,
  listTaskCommentsAndActivities,
  moveSubtaskToGroup,
  renameSubtaskGroup,
  saveTaskCustomFieldValue,
  uploadCommentImage,
} from "../api/pro";
import {
  setTaskProperty,
  updateTaskDates,
  updateTaskProperty,
} from "../api/tasks";
import { CustomField, SubtaskGroup, Task, WPUser } from "../api/types";
import { cleanupTempFile, getClipboardImageFile } from "../utils/clipboard";
import {
  computeReminderPayload,
  formatDateTime,
  getReminderLabel,
  getReminderOptions,
  parseServerDate,
  stripHtml,
  truncate,
} from "../utils/format";
import { tr } from "../utils/i18n";

// 1. Subtask Groups & Subtasks (Pro)
function SubtaskGroupForm({
  boardId,
  taskId,
  group,
  onSuccess,
}: {
  boardId: number;
  taskId: number;
  group?: Pick<SubtaskGroup, "id" | "value">;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState(group?.value ?? "");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit() {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Enter a subtask group name", "请输入子任务组名称"),
      });
      return;
    }
    setIsLoading(true);
    try {
      if (group) {
        await renameSubtaskGroup(boardId, taskId, group.id, title.trim());
        await showToast({
          style: Toast.Style.Success,
          title: tr("Subtask group renamed", "子任务组名称已更新"),
        });
      } else {
        await createSubtaskGroup(boardId, taskId, title.trim());
        await showToast({
          style: Toast.Style.Success,
          title: tr("Subtask group created", "已新建子任务组"),
        });
      }
      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: group
          ? tr("Failed to rename group", "重命名子任务组失败")
          : tr("Failed to create group", "新建子任务组失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={
        group
          ? tr("Rename Subtask Group", "重命名子任务组")
          : tr("Create Subtask Group", "新建子任务组")
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={
              group
                ? tr("Save Name", "保存名称")
                : tr("Create Group", "创建子任务组")
            }
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title={tr("Group Name", "子任务组名称")}
        placeholder={tr(
          "e.g., Design Phase, Launch Checklist",
          "例如：设计阶段、上线检查",
        )}
        value={title}
        onChange={setTitle}
      />
    </Form>
  );
}

export function SubtaskForm({
  boardId,
  taskId,
  groups,
  members,
  defaultGroupId,
  subtask,
  onSuccess,
}: {
  boardId: number;
  taskId: number;
  groups: SubtaskGroup[];
  members: WPUser[];
  defaultGroupId?: number;
  subtask?: Task;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const currentGroupId =
    subtask?.meta?.subtask_group_id !== undefined
      ? Number(subtask.meta.subtask_group_id)
      : (defaultGroupId ?? groups[0]?.id);

  const [groupChoice, setGroupChoice] = useState<string>(
    currentGroupId ? String(currentGroupId) : "__new__",
  );
  const [newGroupName, setNewGroupName] = useState("");
  const [title, setTitle] = useState(subtask?.title ?? "");
  const [description, setDescription] = useState(
    stripHtml(subtask?.description) || "",
  );
  const [dueDate, setDueDate] = useState<Date | null>(
    parseServerDate(subtask?.due_at),
  );
  const [reminderType, setReminderType] = useState<string>(
    subtask?.reminder_type ?? "",
  );
  const [customRemindAt, setCustomRemindAt] = useState<Date | null>(
    parseServerDate(subtask?.remind_at),
  );
  const initialAssigneeIds = (subtask?.assignees ?? []).map((u) =>
    String(u.ID),
  );
  const [assigneeIds, setAssigneeIds] = useState<string[]>(initialAssigneeIds);
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit() {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Enter a subtask title", "请输入子任务名称"),
      });
      return;
    }

    setIsLoading(true);
    try {
      let targetGroupId: number | undefined;
      if (groupChoice === "__new__") {
        if (newGroupName.trim()) {
          const gRes = await createSubtaskGroup(
            boardId,
            taskId,
            newGroupName.trim(),
          );
          targetGroupId = gRes.subtaskGroup?.id;
        }
      } else if (groupChoice) {
        targetGroupId = Number(groupChoice);
      }

      const dueStr = formatDateTime(dueDate);
      const reminder = computeReminderPayload(
        dueDate,
        reminderType,
        customRemindAt,
      );
      const selectedNums = assigneeIds
        .map(Number)
        .filter((n) => !Number.isNaN(n));

      if (subtask) {
        await updateTaskProperty(boardId, subtask.id, {
          title: title.trim(),
          description: description.trim(),
        });
        await updateTaskDates(boardId, subtask.id, {
          due_at: dueStr,
          reminder_type: reminder.reminder_type,
          remind_at: reminder.remind_at,
        });
        const oldSet = new Set(initialAssigneeIds.map(Number));
        const newSet = new Set(selectedNums);
        const toToggle: number[] = [];
        for (const id of newSet) {
          if (!oldSet.has(id)) toToggle.push(id);
        }
        for (const id of oldSet) {
          if (!newSet.has(id)) toToggle.push(id);
        }
        if (toToggle.length > 0) {
          await setTaskProperty(boardId, subtask.id, "assignees", toToggle);
        }
        if (targetGroupId && targetGroupId !== currentGroupId) {
          await moveSubtaskToGroup(boardId, taskId, subtask.id, targetGroupId);
        }
        await showToast({
          style: Toast.Style.Success,
          title: tr("Subtask updated", "子任务已更新"),
        });
      } else {
        await createSubtask(boardId, taskId, {
          title: title.trim(),
          group_id: targetGroupId,
          description: description.trim() || undefined,
          due_at: dueStr,
          reminder_type: reminder.reminder_type || undefined,
          remind_at: reminder.remind_at || undefined,
          assignees: selectedNums,
        });
        await showToast({
          style: Toast.Style.Success,
          title: tr("Subtask added", "子任务已添加"),
        });
      }

      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: subtask
          ? tr("Failed to update subtask", "更新子任务失败")
          : tr("Failed to add subtask", "添加子任务失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={
        subtask
          ? `${tr("Edit Subtask", "编辑子任务")} · ${subtask.title}`
          : tr("Add Subtask", "新建子任务")
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={
              subtask
                ? tr("Save Subtask", "保存子任务")
                : tr("Add Subtask", "添加子任务")
            }
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="group"
        title={tr("Subtask Group", "所属子任务组")}
        value={groupChoice}
        onChange={setGroupChoice}
      >
        {groups.map((g) => (
          <Form.Dropdown.Item key={g.id} value={String(g.id)} title={g.value} />
        ))}
        <Form.Dropdown.Item
          value="__new__"
          title={tr("+ Create New Group…", "+ 新建子任务组…")}
        />
      </Form.Dropdown>
      {groupChoice === "__new__" && (
        <Form.TextField
          id="newGroupName"
          title={tr("New Group Name", "新子任务组名称")}
          placeholder={tr(
            "Leave blank to use default group",
            "留空则加入默认分组",
          )}
          value={newGroupName}
          onChange={setNewGroupName}
        />
      )}
      <Form.TextField
        id="title"
        title={tr("Subtask Title", "子任务名称")}
        placeholder={tr("Enter subtask title…", "输入子任务名称…")}
        value={title}
        onChange={setTitle}
      />
      <Form.TextArea
        id="description"
        title={tr("Subtask Notes", "子任务备注")}
        placeholder={tr(
          "Subtask notes (optional)…",
          "填写子任务详细说明或备注（选填）…",
        )}
        value={description}
        onChange={setDescription}
      />
      <Form.Separator />
      <Form.DatePicker
        id="dueDate"
        title={tr("Due Date", "子任务截止时间")}
        value={dueDate}
        onChange={setDueDate}
      />
      <Form.Dropdown
        id="reminderType"
        title={tr("Reminder", "提醒设置")}
        value={reminderType}
        onChange={setReminderType}
      >
        {getReminderOptions().map((opt) => (
          <Form.Dropdown.Item
            key={opt.value || "none"}
            value={opt.value}
            title={opt.title}
          />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        id="customRemindAt"
        title={tr("Custom Reminder Time", "自定义提醒时间")}
        info={tr(
          "Leave blank to calculate from reminder preset and due date",
          "留空则按提醒预设与截止时间自动计算",
        )}
        value={customRemindAt}
        onChange={setCustomRemindAt}
      />
      <Form.Separator />
      <Form.TagPicker
        id="assignees"
        title={tr("Assignees", "分配成员")}
        placeholder={tr("Assign board members", "选择子任务负责人（可多选）")}
        value={assigneeIds}
        onChange={setAssigneeIds}
      >
        {members.map((m) => (
          <Form.TagPicker.Item
            key={m.ID}
            value={String(m.ID)}
            title={m.display_name}
            icon={Icon.Person}
          />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

export function SubtasksView({
  boardId,
  task,
}: {
  boardId: number;
  task: Pick<Task, "id" | "title">;
}) {
  const [showDetail, setShowDetail] = useState(true);

  const {
    data: groups = [],
    isLoading: loadingGroups,
    revalidate,
  } = useCachedPromise(
    async (bId: number, tId: number) => listSubtaskGroups(bId, tId),
    [boardId, task.id],
  );

  const { data: members = [], isLoading: loadingMembers } = useCachedPromise(
    async (bId: number) => listBoardMembers(bId),
    [boardId],
  );

  async function toggleSubtask(sub: Task) {
    const isClosed = sub.status === "closed";
    try {
      await updateTaskProperty(boardId, sub.id, {
        status: isClosed ? "open" : "closed",
      });
      await showToast({
        style: Toast.Style.Success,
        title: isClosed
          ? tr("Subtask reopened", "子任务已重新打开")
          : tr("Subtask completed", "子任务已完成"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Update failed", "更新状态失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleDeleteSubtask(sub: Task) {
    const ok = await confirmAlert({
      title: tr(
        `Delete subtask "${sub.title}"?`,
        `删除子任务「${sub.title}」？`,
      ),
      primaryAction: {
        title: tr("Delete", "删除"),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    try {
      await deleteSubtask(boardId, sub.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Subtask deleted", "子任务已删除"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete subtask", "删除子任务失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleDeleteGroup(group: SubtaskGroup) {
    const ok = await confirmAlert({
      title: tr(
        `Delete subtask group "${group.value}"?`,
        `删除子任务组「${group.value}」？`,
      ),
      message: tr(
        `All ${group.subtasks.length} subtask(s) in this group will also be deleted.`,
        `该分组下的 ${group.subtasks.length} 个子任务将一并删除，无法恢复。`,
      ),
      primaryAction: {
        title: tr("Delete Group", "删除分组"),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    try {
      await deleteSubtaskGroup(boardId, task.id, group.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Subtask group deleted", "子任务组已删除"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete group", "删除子任务组失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleCloneSubtask(sub: Task) {
    try {
      await cloneSubtask(boardId, sub.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Subtask cloned", "子任务已克隆"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Clone failed", "克隆失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleMoveSubtask(sub: Task, targetGroup: SubtaskGroup) {
    try {
      await moveSubtaskToGroup(boardId, task.id, sub.id, targetGroup.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          `Moved to "${targetGroup.value}"`,
          `已移动到「${targetGroup.value}」`,
        ),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Move failed", "移动失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={loadingGroups || loadingMembers}
      isShowingDetail={showDetail}
      navigationTitle={`${tr("Subtasks & Groups", "子任务组与子任务")} · ${task.title}`}
      searchBarPlaceholder={tr("Search subtasks…", "搜索子任务…")}
    >
      {groups.length === 0 && !loadingGroups ? (
        <List.EmptyView
          title={tr("No Subtasks", "暂无子任务")}
          description={tr(
            "Press Enter to add a subtask, or ⌘G to create a subtask group",
            "按 Enter 新建子任务，或按 ⌘G 新建子任务组",
          )}
          icon={Icon.CheckList}
          actions={
            <ActionPanel>
              <Action.Push
                title={tr("Add Subtask", "新建子任务")}
                icon={Icon.Plus}
                target={
                  <SubtaskForm
                    boardId={boardId}
                    taskId={task.id}
                    groups={groups}
                    members={members}
                    onSuccess={revalidate}
                  />
                }
              />
              <Action.Push
                title={tr("Create Subtask Group", "新建子任务组")}
                icon={Icon.Folder}
                shortcut={{ modifiers: ["cmd"], key: "g" }}
                target={
                  <SubtaskGroupForm
                    boardId={boardId}
                    taskId={task.id}
                    onSuccess={revalidate}
                  />
                }
              />
              <Action
                title={tr("Refresh", "刷新")}
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : (
        groups.map((group) => {
          const doneCount = group.subtasks.filter(
            (s) => s.status === "closed",
          ).length;
          return (
            <List.Section
              key={group.id}
              title={`${group.value} (${doneCount}/${group.subtasks.length})`}
            >
              {group.subtasks.length === 0 ? (
                <List.Item
                  key={`empty-${group.id}`}
                  title={tr("No subtasks in this group", "该分组暂无子任务")}
                  subtitle={tr(
                    "Enter to add subtask, ⇧⌘G to rename group",
                    "按 Enter 添加子任务，或 ⇧⌘G 重命名分组",
                  )}
                  icon={Icon.Folder}
                  detail={
                    <List.Item.Detail
                      markdown={tr(
                        `### Group: ${group.value}\n\nNo subtasks yet. Press **Enter** to add one, or **⇧⌘G** to rename this group.`,
                        `### 分组：${group.value}\n\n暂无子任务。可按 **Enter** 在此分组添加子任务，或按 **⇧⌘G** 重命名此分组。`,
                      )}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title={tr(
                          `Add Subtask to "${group.value}"`,
                          `在「${group.value}」新建子任务`,
                        )}
                        icon={Icon.Plus}
                        target={
                          <SubtaskForm
                            boardId={boardId}
                            taskId={task.id}
                            groups={groups}
                            members={members}
                            defaultGroupId={group.id}
                            onSuccess={revalidate}
                          />
                        }
                      />
                      <Action.Push
                        title={tr("Rename This Group", "重命名此子任务组")}
                        icon={Icon.Pencil}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
                        target={
                          <SubtaskGroupForm
                            boardId={boardId}
                            taskId={task.id}
                            group={group}
                            onSuccess={revalidate}
                          />
                        }
                      />
                      <Action.Push
                        title={tr("Create Subtask Group", "新建子任务组")}
                        icon={Icon.Folder}
                        shortcut={{ modifiers: ["cmd"], key: "g" }}
                        target={
                          <SubtaskGroupForm
                            boardId={boardId}
                            taskId={task.id}
                            onSuccess={revalidate}
                          />
                        }
                      />
                      <Action
                        title={tr("Delete This Group", "删除此子任务组")}
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => handleDeleteGroup(group)}
                      />
                      <Action
                        title={tr("Refresh", "刷新")}
                        icon={Icon.ArrowClockwise}
                        shortcut={{ modifiers: ["cmd"], key: "r" }}
                        onAction={revalidate}
                      />
                    </ActionPanel>
                  }
                />
              ) : (
                group.subtasks.map((sub) => {
                  const isClosed = sub.status === "closed";
                  const descText = stripHtml(sub.description);
                  const assigneesText =
                    sub.assignees?.map((u) => u.display_name).join(", ") || "";
                  const reminderText = [
                    getReminderLabel(sub.reminder_type),
                    sub.remind_at ? sub.remind_at.slice(0, 16) : "",
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <List.Item
                      key={sub.id}
                      title={sub.title}
                      subtitle={
                        !showDetail && descText
                          ? truncate(descText, 30)
                          : undefined
                      }
                      icon={{
                        source: isClosed ? Icon.CheckCircle : Icon.Circle,
                        tintColor: isClosed ? Color.Green : Color.SecondaryText,
                      }}
                      accessories={
                        showDetail
                          ? [
                              ...(sub.due_at
                                ? [{ text: sub.due_at.slice(0, 10) }]
                                : []),
                            ]
                          : [
                              ...(assigneesText
                                ? [{ tag: assigneesText }]
                                : []),
                              ...(sub.due_at
                                ? [{ tag: sub.due_at.slice(0, 16) }]
                                : []),
                              ...(reminderText
                                ? [
                                    {
                                      icon: Icon.Bell,
                                      tooltip: reminderText,
                                    },
                                  ]
                                : []),
                            ]
                      }
                      detail={
                        <List.Item.Detail
                          markdown={`## ${sub.title}\n\n${descText || tr("*No subtask notes*", "*无子任务备注*")}`}
                          metadata={
                            <List.Item.Detail.Metadata>
                              <List.Item.Detail.Metadata.Label
                                title={tr("Group", "所属分组")}
                                text={group.value}
                              />
                              <List.Item.Detail.Metadata.Label
                                title={tr("Status", "状态")}
                                text={
                                  isClosed
                                    ? tr("Completed", "已完成")
                                    : tr("Open", "进行中")
                                }
                              />
                              <List.Item.Detail.Metadata.Label
                                title={tr("Due Date", "截止时间")}
                                text={sub.due_at || tr("Not set", "未设置")}
                              />
                              <List.Item.Detail.Metadata.Label
                                title={tr("Reminder", "提醒")}
                                text={reminderText || tr("Not set", "未设置")}
                              />
                              <List.Item.Detail.Metadata.Label
                                title={tr("Assignees", "负责人")}
                                text={
                                  assigneesText || tr("Unassigned", "未分配")
                                }
                              />
                            </List.Item.Detail.Metadata>
                          }
                        />
                      }
                      actions={
                        <ActionPanel>
                          <ActionPanel.Section
                            title={tr("Subtask", "子任务操作")}
                          >
                            <Action
                              title={
                                isClosed
                                  ? tr("Reopen Subtask", "重新打开子任务")
                                  : tr("Mark as Completed", "标记为已完成")
                              }
                              icon={isClosed ? Icon.Circle : Icon.CheckCircle}
                              onAction={() => toggleSubtask(sub)}
                            />
                            <Action.Push
                              title={tr(
                                "Edit Subtask (Title / Notes / Date / Members)",
                                "编辑子任务（名称/备注/时间/提醒/成员）",
                              )}
                              icon={Icon.Pencil}
                              shortcut={{ modifiers: ["cmd"], key: "e" }}
                              target={
                                <SubtaskForm
                                  boardId={boardId}
                                  taskId={task.id}
                                  groups={groups}
                                  members={members}
                                  defaultGroupId={group.id}
                                  subtask={sub}
                                  onSuccess={revalidate}
                                />
                              }
                            />
                            <Action.Push
                              title={tr("Add Subtask", "新建子任务")}
                              icon={Icon.Plus}
                              shortcut={{ modifiers: ["cmd"], key: "n" }}
                              target={
                                <SubtaskForm
                                  boardId={boardId}
                                  taskId={task.id}
                                  groups={groups}
                                  members={members}
                                  defaultGroupId={group.id}
                                  onSuccess={revalidate}
                                />
                              }
                            />
                            {groups.length > 1 && (
                              <ActionPanel.Submenu
                                title={tr(
                                  "Move to Group",
                                  "移动到其他子任务组",
                                )}
                                icon={Icon.ArrowRight}
                              >
                                {groups
                                  .filter((g) => g.id !== group.id)
                                  .map((targetG) => (
                                    <Action
                                      key={targetG.id}
                                      title={targetG.value}
                                      onAction={() =>
                                        handleMoveSubtask(sub, targetG)
                                      }
                                    />
                                  ))}
                              </ActionPanel.Submenu>
                            )}
                            <Action
                              title={tr("Clone Subtask", "克隆子任务")}
                              icon={Icon.Duplicate}
                              onAction={() => handleCloneSubtask(sub)}
                            />
                            <Action
                              title={tr("Delete Subtask", "删除子任务")}
                              icon={Icon.Trash}
                              style={Action.Style.Destructive}
                              shortcut={{ modifiers: ["ctrl"], key: "x" }}
                              onAction={() => handleDeleteSubtask(sub)}
                            />
                          </ActionPanel.Section>

                          <ActionPanel.Section
                            title={tr("Subtask Groups", "子任务组管理")}
                          >
                            <Action.Push
                              title={tr("Create Subtask Group", "新建子任务组")}
                              icon={Icon.Folder}
                              shortcut={{ modifiers: ["cmd"], key: "g" }}
                              target={
                                <SubtaskGroupForm
                                  boardId={boardId}
                                  taskId={task.id}
                                  onSuccess={revalidate}
                                />
                              }
                            />
                            <Action.Push
                              title={tr(
                                `Rename Group "${group.value}"`,
                                `重命名分组「${group.value}」`,
                              )}
                              icon={Icon.Pencil}
                              shortcut={{
                                modifiers: ["cmd", "shift"],
                                key: "g",
                              }}
                              target={
                                <SubtaskGroupForm
                                  boardId={boardId}
                                  taskId={task.id}
                                  group={group}
                                  onSuccess={revalidate}
                                />
                              }
                            />
                            <Action
                              title={tr(
                                `Delete Group "${group.value}"`,
                                `删除分组「${group.value}」`,
                              )}
                              icon={Icon.Trash}
                              style={Action.Style.Destructive}
                              onAction={() => handleDeleteGroup(group)}
                            />
                          </ActionPanel.Section>

                          <ActionPanel.Section title={tr("View", "视图")}>
                            <Action
                              title={tr("Toggle Detail View", "切换详情面板")}
                              icon={Icon.Sidebar}
                              shortcut={{ modifiers: ["cmd"], key: "d" }}
                              onAction={() => setShowDetail((v) => !v)}
                            />
                            <Action
                              title={tr("Refresh", "刷新")}
                              icon={Icon.ArrowClockwise}
                              shortcut={{ modifiers: ["cmd"], key: "r" }}
                              onAction={revalidate}
                            />
                          </ActionPanel.Section>
                        </ActionPanel>
                      }
                    />
                  );
                })
              )}
            </List.Section>
          );
        })
      )}
    </List>
  );
}

// 2. Comments & Activity View
function AddCommentForm({
  boardId,
  taskId,
  onSuccess,
}: {
  boardId: number;
  taskId: number;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const [comment, setComment] = useState("");
  const [uploadedImages, setUploadedImages] = useState<CommentImage[]>([]);
  const [localFiles, setLocalFiles] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  async function handlePasteClipboardImage(): Promise<CommentImage | null> {
    setIsLoading(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: tr("Uploading clipboard image…", "正在上传剪贴板图片…"),
    });
    let clipFile: Awaited<ReturnType<typeof getClipboardImageFile>> | null =
      null;
    try {
      clipFile = await getClipboardImageFile();
      const img = await uploadCommentImage(boardId, taskId, clipFile.filePath);
      setUploadedImages((prev) => [...prev, img]);
      toast.style = Toast.Style.Success;
      toast.title = tr("Clipboard image attached", "已粘贴剪贴板图片");
      toast.message = [img.title, img.file_size].filter(Boolean).join(" · ");
      return img;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = tr("Failed to paste clipboard image", "粘贴剪贴板图片失败");
      toast.message = error instanceof Error ? error.message : String(error);
      return null;
    } finally {
      cleanupTempFile(clipFile);
      setIsLoading(false);
    }
  }

  async function handleSubmit(alsoGrabClipboard = false) {
    setIsLoading(true);
    let clipFile: Awaited<ReturnType<typeof getClipboardImageFile>> | null =
      null;
    try {
      const imageIds = uploadedImages.map((img) => img.id);

      if (alsoGrabClipboard) {
        clipFile = await getClipboardImageFile();
        const img = await uploadCommentImage(
          boardId,
          taskId,
          clipFile.filePath,
        );
        imageIds.push(img.id);
      }

      for (const filePath of localFiles) {
        const img = await uploadCommentImage(boardId, taskId, filePath);
        imageIds.push(img.id);
      }

      if (!comment.trim() && imageIds.length === 0) {
        await showToast({
          style: Toast.Style.Failure,
          title: tr(
            "Enter a comment or attach an image",
            "请输入评论内容或粘贴图片",
          ),
        });
        return;
      }

      await createTaskComment(boardId, taskId, comment.trim(), imageIds);
      await showToast({
        style: Toast.Style.Success,
        title:
          imageIds.length > 0
            ? tr(
                `Comment posted (${imageIds.length} image${imageIds.length > 1 ? "s" : ""})`,
                `评论已发布（含 ${imageIds.length} 张图片）`,
              )
            : tr("Comment posted", "评论已发布"),
      });
      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to post comment", "发表评论失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      cleanupTempFile(clipFile);
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={tr(
        "Post Comment (Supports Clipboard Images)",
        "发表评论（支持粘贴剪贴板图片）",
      )}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Post Comment", "发表评论")}
            icon={Icon.Message}
            onSubmit={() => handleSubmit(false)}
          />
          <Action
            title={tr("Paste Clipboard Image", "粘贴剪贴板图片")}
            icon={Icon.Image}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={handlePasteClipboardImage}
          />
          <Action
            title={tr(
              "Attach Clipboard Image & Post",
              "附带当前剪贴板图片并直接发表",
            )}
            icon={Icon.Upload}
            shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
            onAction={() => handleSubmit(true)}
          />
          {uploadedImages.length > 0 && (
            <Action
              title={tr("Clear Pasted Images", "清除已粘贴的图片")}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => setUploadedImages([])}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="comment"
        title={tr("Comment", "评论内容")}
        placeholder={tr(
          "Write your comment (optional if attaching images)…",
          "输入评论内容（仅发送图片时可留空）…",
        )}
        value={comment}
        onChange={setComment}
      />
      <Form.Description
        title={tr("Clipboard Images", "剪贴板图片")}
        text={
          uploadedImages.length > 0
            ? tr(
                `Attached ${uploadedImages.length} image(s): ${uploadedImages
                  .map(
                    (img, idx) =>
                      `${idx + 1}. ${img.title || `image-${img.id}`}${img.file_size ? ` (${img.file_size})` : ""}`,
                  )
                  .join(", ")}. Press ⇧⌘V to attach more.`,
                `已附加 ${uploadedImages.length} 张图片：${uploadedImages
                  .map(
                    (img, idx) =>
                      `${idx + 1}. ${img.title || `image-${img.id}`}${img.file_size ? ` (${img.file_size})` : ""}`,
                  )
                  .join("，")}\n可继续按 ⇧⌘V 粘贴更多图片`,
              )
            : tr(
                "Press ⇧⌘V to paste clipboard screenshot/image (multiple supported), or ⇧⌘↵ to attach clipboard image & post directly.",
                "按 ⇧⌘V 粘贴剪贴板截图/图片（可连续粘贴多张），或按 ⇧⌘↵ 直接附带当前剪贴板图片发表",
              )
        }
      />
      <Form.FilePicker
        id="localImages"
        title={tr("Local Images (Optional)", "本地图片（选填）")}
        allowMultipleSelection
        value={localFiles}
        onChange={setLocalFiles}
      />
    </Form>
  );
}

export function CommentsAndActivityView({
  boardId,
  task,
}: {
  boardId: number;
  task: Task;
}) {
  const [showDetail, setShowDetail] = useState(false);
  const { data, isLoading, revalidate } = useCachedPromise(
    async (bId: number, tId: number) => listTaskCommentsAndActivities(bId, tId),
    [boardId, task.id],
  );

  const comments = data?.comments ?? [];
  const activities = data?.activities ?? [];

  async function handleDeleteComment(commentId: number) {
    const ok = await confirmAlert({
      title: tr("Delete this comment?", "删除这条评论？"),
      primaryAction: {
        title: tr("Delete", "删除"),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    try {
      await deleteTaskComment(boardId, commentId);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Comment deleted", "评论已删除"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete comment", "删除评论失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      navigationTitle={`${tr("Comments & Activity", "评论与动态")} · ${task.title}`}
      actions={
        <ActionPanel>
          <Action.Push
            title={tr("Post New Comment", "发表新评论（支持粘贴图片）")}
            icon={Icon.Message}
            target={
              <AddCommentForm
                boardId={boardId}
                taskId={task.id}
                onSuccess={revalidate}
              />
            }
          />
        </ActionPanel>
      }
    >
      <List.Section
        title={tr(`Comments (${comments.length})`, `评论 (${comments.length})`)}
      >
        {comments.map((c) => {
          const imgs = c.images ?? [];
          const imageMd = imgs
            .map((img) => {
              const url = img.secure_url || img.public_url || img.full_url;
              return url ? `![${img.title || "image"}](${url})` : "";
            })
            .filter(Boolean)
            .join("\n\n");

          return (
            <List.Item
              key={`c-${c.id}`}
              title={c.title}
              subtitle={c.subtitle}
              icon={imgs.length > 0 ? Icon.Image : Icon.Bubble}
              accessories={[
                ...(imgs.length > 0
                  ? [
                      {
                        tag: {
                          value: tr(
                            `${imgs.length} img`,
                            `图片 ${imgs.length}`,
                          ),
                          color: Color.Blue,
                        },
                      },
                    ]
                  : []),
                { text: c.created_at?.slice(0, 16) ?? "" },
              ]}
              detail={
                <List.Item.Detail
                  markdown={`${c.title}\n\n${imageMd}`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title={tr("Author", "评论人")}
                        text={c.subtitle || "-"}
                      />
                      <List.Item.Detail.Metadata.Label
                        title={tr("Time", "时间")}
                        text={c.created_at?.slice(0, 16) || "-"}
                      />
                      <List.Item.Detail.Metadata.Label
                        title={tr("Images", "图片数量")}
                        text={String(imgs.length)}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.Push
                    title={tr("Post New Comment", "发表新评论（支持粘贴图片）")}
                    icon={Icon.Message}
                    shortcut={{ modifiers: ["cmd"], key: "n" }}
                    target={
                      <AddCommentForm
                        boardId={boardId}
                        taskId={task.id}
                        onSuccess={revalidate}
                      />
                    }
                  />
                  {imgs.length > 0 &&
                    (imgs[0].secure_url ||
                      imgs[0].public_url ||
                      imgs[0].full_url) && (
                      <Action.OpenInBrowser
                        title={tr(
                          "Open Image in Browser",
                          "在浏览器查看评论图片",
                        )}
                        url={
                          (imgs[0].secure_url ||
                            imgs[0].public_url ||
                            imgs[0].full_url)!
                        }
                      />
                    )}
                  <Action
                    title={tr("Toggle Detail View", "切换详情面板")}
                    icon={Icon.Sidebar}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                    onAction={() => setShowDetail((v) => !v)}
                  />
                  <Action
                    title={tr("Delete Comment", "删除评论")}
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDeleteComment(c.id)}
                  />
                  <Action
                    title={tr("Refresh", "刷新")}
                    icon={Icon.ArrowClockwise}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Section
        title={tr(
          `Activity Log (${activities.length})`,
          `动态记录 (${activities.length})`,
        )}
      >
        {activities.map((a) => (
          <List.Item
            key={`a-${a.id}`}
            title={a.title}
            subtitle={a.subtitle || undefined}
            icon={Icon.Clock}
            accessories={[{ text: a.created_at?.slice(0, 16) ?? "" }]}
            detail={
              <List.Item.Detail
                markdown={`### ${a.title}\n\n${a.subtitle || ""}`}
              />
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title={tr("Post New Comment", "发表新评论（支持粘贴图片）")}
                  icon={Icon.Message}
                  shortcut={{ modifiers: ["cmd"], key: "n" }}
                  target={
                    <AddCommentForm
                      boardId={boardId}
                      taskId={task.id}
                      onSuccess={revalidate}
                    />
                  }
                />
                <Action
                  title={tr("Toggle Detail View", "切换详情面板")}
                  icon={Icon.Sidebar}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() => setShowDetail((v) => !v)}
                />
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
      </List.Section>
    </List>
  );
}

// 3. Custom Fields View (Pro)
function EditCustomFieldForm({
  boardId,
  taskId,
  field,
  currentValue,
  onSuccess,
}: {
  boardId: number;
  taskId: number;
  field: CustomField;
  currentValue: string;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(currentValue);
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit() {
    setIsLoading(true);
    try {
      await saveTaskCustomFieldValue(boardId, taskId, field.id, value);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Custom field saved", "自定义字段已保存"),
      });
      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to save field", "保存自定义字段失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`${tr("Edit", "编辑")} ${field.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Save Value", "保存")}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="value"
        title={field.title}
        value={value}
        onChange={setValue}
      />
    </Form>
  );
}

export function CustomFieldsView({
  boardId,
  task,
}: {
  boardId: number;
  task: Task;
}) {
  const { data, isLoading, revalidate } = useCachedPromise(
    async (bId: number, tId: number) => {
      const [fields, values] = await Promise.all([
        listBoardCustomFields(bId),
        getTaskCustomFieldValues(bId, tId),
      ]);
      return { fields, values };
    },
    [boardId, task.id],
  );

  const fields = data?.fields ?? [];
  const values = data?.values ?? [];

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${tr("Custom Fields", "自定义字段")}: ${task.title}`}
      searchBarPlaceholder={tr("Search custom fields…", "搜索自定义字段…")}
    >
      {fields.map((field) => {
        const match = values.find((v) => v.foreign_id === field.id);
        const displayVal = match?.settings?.value
          ? String(match.settings.value)
          : tr("Not set", "未设置");

        return (
          <List.Item
            key={field.id}
            title={field.title}
            subtitle={field.type}
            icon={Icon.Tag}
            accessories={[{ tag: displayVal }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title={tr("Edit Value", "编辑字段值")}
                  icon={Icon.Pencil}
                  target={
                    <EditCustomFieldForm
                      boardId={boardId}
                      taskId={task.id}
                      field={field}
                      currentValue={
                        match?.settings?.value
                          ? String(match.settings.value)
                          : ""
                      }
                      onSuccess={revalidate}
                    />
                  }
                />
                <Action
                  title={tr("Refresh", "刷新")}
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
