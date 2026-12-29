import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { getBoard, listBoards } from "./api/boards";
import { createTaskFromTemplate, listTemplateTasks } from "./api/extras";
import { Task } from "./api/types";
import { tr } from "./utils/i18n";

function CreateFromTemplateForm({ template }: { template: Task }) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState(template.title);
  const [boardId, setBoardId] = useState<string>(String(template.board_id));
  const [stageId, setStageId] = useState<string>(
    template.stage_id ? String(template.stage_id) : "",
  );
  const [copySubtasks, setCopySubtasks] = useState(true);
  const [copyLabels, setCopyLabels] = useState(true);
  const [copyAssignees, setCopyAssignees] = useState(true);
  const [copyAttachments, setCopyAttachments] = useState(true);
  const [copyCustomFields, setCopyCustomFields] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const { data: boards = [], isLoading: loadingBoards } = useCachedPromise(
    async () => listBoards(),
    [],
  );

  const { data: boardDetail, isLoading: loadingStages } = useCachedPromise(
    async (id: string) => (id ? getBoard(Number(id)) : null),
    [boardId],
  );

  const stages = boardDetail?.stages ?? boardDetail?.board?.stages ?? [];

  useEffect(() => {
    if (stages.length > 0 && !stages.some((s) => String(s.id) === stageId)) {
      setStageId(String(stages[0].id));
    }
  }, [stages, stageId]);

  async function handleSubmit() {
    if (!title.trim() || !boardId || !stageId) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr(
          "Title, board, and stage are required",
          "请填写任务标题并选择看板和阶段",
        ),
      });
      return;
    }
    setSubmitting(true);
    try {
      await createTaskFromTemplate(Number(template.board_id), template.id, {
        title: title.trim(),
        board_id: Number(boardId),
        stage_id: Number(stageId),
        assignee: copyAssignees,
        subtask: copySubtasks,
        label: copyLabels,
        attachment: copyAttachments,
        custom_field: copyCustomFields,
      });
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          `Created "${title.trim()}" from template`,
          `已从模板创建「${title.trim()}」`,
        ),
      });
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to create from template", "从模板创建失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting || loadingBoards || loadingStages}
      navigationTitle={`${tr("Create from Template", "从模板创建")} · ${template.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Create Task", "创建任务")}
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title={tr("New Task Title", "新任务标题")}
        value={title}
        onChange={setTitle}
      />
      <Form.Dropdown
        id="boardId"
        title={tr("Target Board", "目标看板")}
        value={boardId}
        onChange={setBoardId}
      >
        {boards.map((b) => (
          <Form.Dropdown.Item key={b.id} value={String(b.id)} title={b.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="stageId"
        title={tr("Target Stage", "目标阶段")}
        value={stageId}
        onChange={setStageId}
      >
        {stages.map((s) => (
          <Form.Dropdown.Item key={s.id} value={String(s.id)} title={s.title} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.Checkbox
        id="subtasks"
        label={tr("Copy Subtasks", "复制子任务")}
        value={copySubtasks}
        onChange={setCopySubtasks}
      />
      <Form.Checkbox
        id="labels"
        label={tr("Copy Labels (same board)", "复制标签（同看板生效）")}
        value={copyLabels}
        onChange={setCopyLabels}
      />
      <Form.Checkbox
        id="assignees"
        label={tr("Copy Assignees (same board)", "复制负责人（同看板生效）")}
        value={copyAssignees}
        onChange={setCopyAssignees}
      />
      <Form.Checkbox
        id="attachments"
        label={tr("Copy Attachments (same board)", "复制附件（同看板生效）")}
        value={copyAttachments}
        onChange={setCopyAttachments}
      />
      <Form.Checkbox
        id="customFields"
        label={tr(
          "Copy Custom Fields (same board)",
          "复制自定义字段（同看板生效）",
        )}
        value={copyCustomFields}
        onChange={setCopyCustomFields}
      />
    </Form>
  );
}

export default function Command() {
  const {
    data: templates = [],
    isLoading,
    revalidate,
  } = useCachedPromise(async () => listTemplateTasks(), []);

  return (
    <List
      isLoading={isLoading}
      navigationTitle={tr("Task Templates (Pro)", "任务模板（Pro）")}
      searchBarPlaceholder={tr("Search task templates…", "搜索任务模板…")}
    >
      {templates.length === 0 && !isLoading ? (
        <List.EmptyView
          title={tr("No Task Templates", "暂无任务模板")}
          description={tr(
            "Mark a task as a template in FluentBoards (Pro) to use it here",
            "请先在 FluentBoards 网页端将任务标记为模板（Pro 功能）",
          )}
          icon={Icon.Document}
          actions={
            <ActionPanel>
              <Action
                title={tr("Refresh", "刷新")}
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : (
        templates.map((tpl) => (
          <List.Item
            key={tpl.id}
            title={tpl.title}
            subtitle={tpl.board?.title}
            icon={{ source: Icon.Duplicate, tintColor: Color.Purple }}
            accessories={[
              ...(tpl.labels?.slice(0, 2).map((l) => ({
                tag: { value: l.title, color: l.bg_color || Color.Blue },
              })) ?? []),
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title={tr("Create Task from Template", "从此模板创建任务")}
                  icon={Icon.Plus}
                  target={<CreateFromTemplateForm template={tpl} />}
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
        ))
      )}
    </List>
  );
}
