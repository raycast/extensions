import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { getBoard, getBoardLabels, listBoards } from "../api/boards";
import {
  addLabelToTask,
  addUrlAttachment,
  Attachment,
  createBoardLabel,
  deleteBoardLabel,
  LabelColorInput,
  listAttachments,
  listBoardMembers,
  removeLabelFromTask,
  updateBoardLabel,
  uploadAttachmentFiles,
} from "../api/extras";
import {
  createSubtask,
  createSubtaskGroup,
  listSubtaskGroups,
  renameSubtaskGroup,
} from "../api/pro";
import {
  createTask,
  getTask,
  setTaskProperty,
  updateTaskDates,
  updateTaskProperty,
} from "../api/tasks";
import { listTimeTracks, setEstimatedTime } from "../api/time";
import { Label, SubtaskGroup, Task, TaskPriority, WPUser } from "../api/types";
import {
  cleanupTempFile,
  ClipboardImageFile,
  getClipboardImageFile,
} from "../utils/clipboard";
import {
  computeReminderPayload,
  findLabelColorPreset,
  formatDateTime,
  formatMinutes,
  getLabelColorGroupTitle,
  getLabelColorTitle,
  getReminderOptions,
  LABEL_COLOR_PALETTE,
  LabelColorGroup,
  parseDurationToMinutes,
  parseServerDate,
  stripHtml,
} from "../utils/format";
import { tr } from "../utils/i18n";
import { AttachmentsView } from "./AttachmentsView";
import { AddBoardMemberView } from "./TaskMetaViews";
import { SubtasksView } from "./TaskProViews";

const COLOR_GROUPS: LabelColorGroup[] = ["bold", "soft", "strong"];

interface TaskFormProps {
  defaultBoardId?: number;
  task?: Task;
  onSuccess?: () => void;
}

export function TaskForm({ defaultBoardId, task, onSuccess }: TaskFormProps) {
  const { pop, push } = useNavigation();
  const isEditing = Boolean(task);

  const [boardId, setBoardId] = useState<string>(
    task ? String(task.board_id) : defaultBoardId ? String(defaultBoardId) : "",
  );
  const [stageId, setStageId] = useState<string>(
    task?.stage_id ? String(task.stage_id) : "",
  );
  const [title, setTitle] = useState(task?.title ?? "");
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "low",
  );
  const [description, setDescription] = useState(
    stripHtml(task?.description) || "",
  );

  // Assignees & Labels
  const [assigneeIds, setAssigneeIds] = useState<string[]>(
    (task?.assignees ?? []).map((u) => String(u.ID)),
  );
  const [labelIds, setLabelIds] = useState<string[]>(
    (task?.labels ?? []).map((l) => String(l.id)),
  );
  // Inline Label Editor / Creator (right inside TaskForm, no new panel needed)
  const [labelEditTarget, setLabelEditTarget] = useState<string>("__new__");
  const [labelTextInput, setLabelTextInput] = useState("");
  const [labelColorPreset, setLabelColorPreset] = useState("green-bold");
  const [labelCustomHex, setLabelCustomHex] = useState("");
  const [isLabelFieldFocused, setIsLabelFieldFocused] = useState(false);

  // Dates, Reminder & Estimated Time
  const [startDate, setStartDate] = useState<Date | null>(
    parseServerDate(task?.started_at),
  );
  const [dueDate, setDueDate] = useState<Date | null>(
    parseServerDate(task?.due_at),
  );
  const [reminderType, setReminderType] = useState<string>(
    task?.reminder_type ?? "",
  );
  const [customRemindAt, setCustomRemindAt] = useState<Date | null>(
    parseServerDate(task?.remind_at),
  );
  const [estimatedTimeStr, setEstimatedTimeStr] = useState("");

  // Attachments (Pro)
  const [attachmentFiles, setAttachmentFiles] = useState<string[]>([]);
  const [queuedClipboardFiles, setQueuedClipboardFiles] = useState<
    ClipboardImageFile[]
  >([]);
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentUrlTitle, setAttachmentUrlTitle] = useState("");

  // Quick Subtask Group & Subtasks
  const [subtaskGroupChoice, setSubtaskGroupChoice] =
    useState<string>("__new__");
  const [subtaskGroupName, setSubtaskGroupName] = useState("");
  const [subtaskTitlesText, setSubtaskTitlesText] = useState("");
  const [subtaskNote, setSubtaskNote] = useState("");
  const [subtaskDueDate, setSubtaskDueDate] = useState<Date | null>(null);
  const [subtaskReminderType, setSubtaskReminderType] = useState<string>("");
  const [subtaskCustomRemindAt, setSubtaskCustomRemindAt] =
    useState<Date | null>(null);
  const [subtaskAssigneeIds, setSubtaskAssigneeIds] = useState<string[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Track initial values for diffing on edit
  const initialAssigneesRef = useRef<number[]>(
    (task?.assignees ?? []).map((u) => Number(u.ID)),
  );
  const initialLabelsRef = useRef<number[]>(
    (task?.labels ?? []).map((l) => Number(l.id)),
  );
  const initialEstimatedRef = useRef<number | null>(null);
  const hydratedTaskRef = useRef(false);
  const hydratedEstRef = useRef(false);
  const hydratedGroupRef = useRef(false);

  const numericBoardId = boardId ? Number(boardId) : 0;

  const { data: boards = [], isLoading: loadingBoards } = useCachedPromise(
    async () => listBoards(),
    [],
  );

  useEffect(() => {
    if (!boardId && boards.length > 0) {
      setBoardId(String(boards[0].id));
    }
  }, [boards, boardId]);

  const { data: boardDetail, isLoading: loadingStages } = useCachedPromise(
    async (id: number) => (id ? getBoard(id) : null),
    [numericBoardId],
  );

  const {
    data: boardMembers = [],
    isLoading: loadingMembers,
    revalidate: revalidateMembers,
  } = useCachedPromise(
    async (id: number): Promise<WPUser[]> => (id ? listBoardMembers(id) : []),
    [numericBoardId],
  );

  const {
    data: boardLabels = [],
    isLoading: loadingLabels,
    revalidate: revalidateLabels,
  } = useCachedPromise(
    async (id: number): Promise<Label[]> => (id ? getBoardLabels(id) : []),
    [numericBoardId],
  );

  const { data: freshTask, isLoading: loadingTask } = useCachedPromise(
    async (bId: number, tId: number) => (bId && tId ? getTask(bId, tId) : null),
    [numericBoardId, task?.id ?? 0],
  );

  const { data: timeData } = useCachedPromise(
    async (bId: number, tId: number) =>
      bId && tId ? listTimeTracks(bId, tId).catch(() => null) : null,
    [numericBoardId, task?.id ?? 0],
  );

  const { data: existingGroups = [], revalidate: revalidateGroups } =
    useCachedPromise(
      async (bId: number, tId: number): Promise<SubtaskGroup[]> =>
        bId && tId ? listSubtaskGroups(bId, tId).catch(() => []) : [],
      [numericBoardId, task?.id ?? 0],
    );

  const { data: existingAttachments = [], revalidate: revalidateAttachments } =
    useCachedPromise(
      async (bId: number, tId: number): Promise<Attachment[]> =>
        bId && tId ? listAttachments(bId, tId).catch(() => []) : [],
      [numericBoardId, task?.id ?? 0],
    );

  const queuedClipRef = useRef<ClipboardImageFile[]>([]);
  queuedClipRef.current = queuedClipboardFiles;
  useEffect(() => {
    return () => {
      for (const f of queuedClipRef.current) {
        cleanupTempFile(f);
      }
    };
  }, []);

  async function handleQueueClipboardAttachment() {
    try {
      const clip = await getClipboardImageFile();
      setQueuedClipboardFiles((prev) => [...prev, clip]);
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          "Clipboard image queued for upload",
          "已添加剪贴板图片到待上传附件",
        ),
        message: tr(
          "Will be uploaded when you submit the task",
          "提交任务时将自动上传",
        ),
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to read clipboard image", "读取剪贴板图片失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  useEffect(() => {
    if (!freshTask || hydratedTaskRef.current) return;
    hydratedTaskRef.current = true;

    const aIds = (freshTask.assignees ?? []).map((u) => Number(u.ID));
    const lIds = (freshTask.labels ?? []).map((l) => Number(l.id));
    initialAssigneesRef.current = aIds;
    initialLabelsRef.current = lIds;

    setTitle(freshTask.title ?? "");
    setPriority(freshTask.priority ?? "");
    setDescription(stripHtml(freshTask.description) || "");
    setAssigneeIds(aIds.map(String));
    setLabelIds(lIds.map(String));
    setStartDate(parseServerDate(freshTask.started_at));
    setDueDate(parseServerDate(freshTask.due_at));
    setReminderType(freshTask.reminder_type ?? "");
    setCustomRemindAt(parseServerDate(freshTask.remind_at));
  }, [freshTask]);

  useEffect(() => {
    if (!timeData || hydratedEstRef.current) return;
    hydratedEstRef.current = true;
    const est = Number(timeData.estimated_minutes ?? 0);
    initialEstimatedRef.current = est;
    if (est > 0) {
      setEstimatedTimeStr(formatMinutes(est));
    }
  }, [timeData]);

  useEffect(() => {
    if (!isEditing || hydratedGroupRef.current || existingGroups.length === 0) {
      return;
    }
    hydratedGroupRef.current = true;
    setSubtaskGroupChoice(String(existingGroups[0].id));
  }, [isEditing, existingGroups]);

  const selectedBoard = boards.find((b) => String(b.id) === boardId);
  const stages =
    boardDetail?.stages ??
    boardDetail?.board?.stages ??
    selectedBoard?.stages ??
    [];

  useEffect(() => {
    if (
      !task &&
      stages.length > 0 &&
      !stages.some((s) => String(s.id) === stageId)
    ) {
      setStageId(String(stages[0].id));
    }
  }, [stages, stageId, task]);

  function handleBoardChange(nextBoardId: string) {
    setBoardId(nextBoardId);
    setAssigneeIds([]);
    setLabelIds([]);
    setLabelEditTarget("__new__");
    setLabelTextInput("");
    setLabelColorPreset("green-bold");
    setLabelCustomHex("");
    setSubtaskAssigneeIds([]);
  }

  function handleLabelTargetChange(nextTarget: string) {
    setLabelEditTarget(nextTarget);
    if (nextTarget === "__new__") {
      setLabelTextInput("");
      setLabelColorPreset("green-bold");
      setLabelCustomHex("");
      return;
    }
    const found = boardLabels.find((l) => String(l.id) === nextTarget);
    if (found) {
      setLabelTextInput(found.title ?? "");
      const preset =
        found.settings?.color_preset ||
        findLabelColorPreset(found.bg_color)?.preset;
      if (preset) {
        setLabelColorPreset(preset);
        setLabelCustomHex("");
      } else if (found.bg_color) {
        setLabelColorPreset("__custom__");
        setLabelCustomHex(found.bg_color);
      } else {
        setLabelColorPreset("green-bold");
        setLabelCustomHex("");
      }
    }
  }

  function buildInlineLabelColor(): LabelColorInput | null {
    if (labelColorPreset === "__custom__") {
      const hex = labelCustomHex.trim();
      if (!/^#[0-9a-fA-F]{3,8}$/.test(hex)) {
        return null;
      }
      return { bgColor: hex, textColor: "#ffffff" };
    }
    return { colorPreset: labelColorPreset };
  }

  async function applyInlineLabel(stayInForm: boolean): Promise<number[]> {
    const colorInput = buildInlineLabelColor();
    if (!colorInput) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Invalid custom label color", "自定义标签颜色格式无效"),
        message: tr(
          "Use a hex color like #4bce97",
          "请输入如 #4bce97 的十六进制色值",
        ),
      });
      throw new Error("Invalid hex color");
    }

    const createdIds: number[] = [];
    if (labelEditTarget === "__new__") {
      const names = labelTextInput
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (names.length === 0) {
        if (stayInForm) {
          await showToast({
            style: Toast.Style.Failure,
            title: tr("Enter label text first", "请先输入新标签文字"),
          });
        }
        return [];
      }
      for (const name of names) {
        const res = await createBoardLabel(numericBoardId, {
          ...colorInput,
          label: name,
        });
        if (res.label?.id) {
          createdIds.push(Number(res.label.id));
        }
      }
      if (stayInForm) {
        revalidateLabels();
        if (createdIds.length > 0) {
          setLabelIds((prev) => {
            const set = new Set(prev);
            for (const id of createdIds) set.add(String(id));
            return Array.from(set);
          });
        }
        setLabelTextInput("");
        await showToast({
          style: Toast.Style.Success,
          title: tr(
            `Created & selected ${createdIds.length} label(s)`,
            `已新增并选中 ${createdIds.length} 个标签`,
          ),
        });
      }
    } else {
      const targetId = Number(labelEditTarget);
      const found = boardLabels.find((l) => l.id === targetId);
      const currentPreset =
        found?.settings?.color_preset ||
        findLabelColorPreset(found?.bg_color)?.preset ||
        "";
      const textChanged =
        found && labelTextInput.trim() !== (found.title ?? "");
      const colorChanged =
        found &&
        (labelColorPreset === "__custom__"
          ? labelCustomHex.trim().toLowerCase() !==
            (found.bg_color ?? "").toLowerCase()
          : labelColorPreset !== currentPreset);

      if (stayInForm || textChanged || colorChanged) {
        await updateBoardLabel(numericBoardId, targetId, {
          ...colorInput,
          label: labelTextInput.trim(),
        });
        if (stayInForm) {
          revalidateLabels();
          await showToast({
            style: Toast.Style.Success,
            title: tr(
              `Updated label "${labelTextInput.trim() || "Untitled"}"`,
              `已更新标签「${labelTextInput.trim() || "无文字"}」`,
            ),
          });
        }
      }
    }
    return createdIds;
  }

  async function handleSaveInlineLabelNow() {
    if (!numericBoardId) return;
    setIsSubmitting(true);
    try {
      await applyInlineLabel(true);
    } catch (error) {
      if (!(error instanceof Error && error.message === "Invalid hex color")) {
        await showToast({
          style: Toast.Style.Failure,
          title: tr("Failed to save label", "保存标签失败"),
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeleteSelectedBoardLabel() {
    if (!numericBoardId || labelEditTarget === "__new__") return;
    const targetId = Number(labelEditTarget);
    const found = boardLabels.find((l) => l.id === targetId);
    setIsSubmitting(true);
    try {
      await deleteBoardLabel(numericBoardId, targetId);
      setLabelIds((prev) => prev.filter((id) => Number(id) !== targetId));
      setLabelEditTarget("__new__");
      setLabelTextInput("");
      revalidateLabels();
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          `Deleted label "${found?.title || targetId}"`,
          `已删除标签「${found?.title || targetId}」`,
        ),
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete label", "删除标签失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitTask(openSubtasksAfter = false) {
    if (!title.trim() || !boardId || (!task && !stageId)) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr(
          "Title, board, and stage are required",
          "请填写任务标题，并选择看板与阶段",
        ),
      });
      return;
    }

    const parsedEstimate = parseDurationToMinutes(estimatedTimeStr);
    if (parsedEstimate !== null && Number.isNaN(parsedEstimate)) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Invalid estimated time format", "预估工时格式不正确"),
        message: tr(
          "Use formats like 90 (min), 1.5h, or 1h 30m",
          "请输入如 90（分钟）、1.5h 或 1h 30m",
        ),
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const targetBoardId = Number(boardId);
      const selectedAssigneeNums = assigneeIds
        .map(Number)
        .filter((n) => !Number.isNaN(n));
      const finalLabelNums = labelIds
        .map(Number)
        .filter((n) => !Number.isNaN(n));

      const newlyCreatedLabelIds = await applyInlineLabel(false);
      for (const id of newlyCreatedLabelIds) {
        if (!finalLabelNums.includes(id)) {
          finalLabelNums.push(id);
        }
      }

      const startStr = formatDateTime(startDate);
      const dueStr = formatDateTime(dueDate);
      const reminder = computeReminderPayload(
        dueDate,
        reminderType,
        customRemindAt,
      );

      let savedTaskId: number;
      let savedTaskTitle = title.trim();

      if (task) {
        savedTaskId = task.id;
        await updateTaskProperty(targetBoardId, task.id, {
          title: savedTaskTitle,
          priority,
          description,
        });

        await updateTaskDates(targetBoardId, task.id, {
          started_at: startStr,
          due_at: dueStr,
          reminder_type: reminder.reminder_type,
          remind_at: reminder.remind_at,
        });

        const oldAssignees = new Set(initialAssigneesRef.current);
        const newAssignees = new Set(selectedAssigneeNums);
        const toToggleAssignees: number[] = [];
        for (const id of newAssignees) {
          if (!oldAssignees.has(id)) toToggleAssignees.push(id);
        }
        for (const id of oldAssignees) {
          if (!newAssignees.has(id)) toToggleAssignees.push(id);
        }
        if (toToggleAssignees.length > 0) {
          await setTaskProperty(
            targetBoardId,
            task.id,
            "assignees",
            toToggleAssignees,
          );
        }

        const oldLabels = new Set(initialLabelsRef.current);
        const newLabels = new Set(finalLabelNums);
        for (const id of newLabels) {
          if (!oldLabels.has(id)) {
            await addLabelToTask(targetBoardId, task.id, id);
          }
        }
        for (const id of oldLabels) {
          if (!newLabels.has(id)) {
            await removeLabelFromTask(targetBoardId, task.id, id);
          }
        }

        if (parsedEstimate !== null) {
          if (parsedEstimate !== initialEstimatedRef.current) {
            await setEstimatedTime(targetBoardId, task.id, parsedEstimate);
          }
        } else if (
          initialEstimatedRef.current &&
          initialEstimatedRef.current > 0
        ) {
          await setEstimatedTime(targetBoardId, task.id, 0);
        }
      } else {
        const created = await createTask(targetBoardId, {
          title: savedTaskTitle,
          stage_id: Number(stageId),
          priority,
          description,
          started_at: startStr,
          due_at: dueStr,
          assignees: selectedAssigneeNums,
          labels: finalLabelNums,
        });
        savedTaskId = created.task.id;
        savedTaskTitle = created.task.title || savedTaskTitle;

        if (reminder.reminder_type || reminder.remind_at) {
          await updateTaskDates(targetBoardId, savedTaskId, {
            started_at: startStr,
            due_at: dueStr,
            reminder_type: reminder.reminder_type,
            remind_at: reminder.remind_at,
          });
        }

        if (parsedEstimate !== null && parsedEstimate > 0) {
          await setEstimatedTime(targetBoardId, savedTaskId, parsedEstimate);
        }
      }

      const subtaskTitles = subtaskTitlesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const groupNameTrimmed = subtaskGroupName.trim();

      let targetGroupId: number | undefined;
      if (isEditing && subtaskGroupChoice !== "__new__") {
        targetGroupId = Number(subtaskGroupChoice);
        const matched = existingGroups.find((g) => g.id === targetGroupId);
        if (
          targetGroupId &&
          groupNameTrimmed &&
          matched &&
          groupNameTrimmed !== matched.value
        ) {
          await renameSubtaskGroup(
            targetBoardId,
            savedTaskId,
            targetGroupId,
            groupNameTrimmed,
          );
        }
      } else if (groupNameTrimmed || subtaskTitles.length > 0) {
        const gRes = await createSubtaskGroup(
          targetBoardId,
          savedTaskId,
          groupNameTrimmed || tr("Subtasks", "子任务"),
        );
        targetGroupId = gRes.subtaskGroup?.id;
      }

      if (subtaskTitles.length > 0) {
        const subDueStr = formatDateTime(subtaskDueDate);
        const subReminder = computeReminderPayload(
          subtaskDueDate,
          subtaskReminderType,
          subtaskCustomRemindAt,
        );
        const subAssignees = subtaskAssigneeIds
          .map(Number)
          .filter((n) => !Number.isNaN(n));

        for (const subTitle of subtaskTitles) {
          await createSubtask(targetBoardId, savedTaskId, {
            title: subTitle,
            group_id: targetGroupId,
            description: subtaskNote.trim() || undefined,
            due_at: subDueStr,
            reminder_type: subReminder.reminder_type || undefined,
            remind_at: subReminder.remind_at || undefined,
            assignees: subAssignees,
          });
        }
      }

      let addedAttachmentsCount = 0;
      const allAttachmentPaths = [
        ...attachmentFiles,
        ...queuedClipboardFiles.map((f) => f.filePath),
      ];
      if (allAttachmentPaths.length > 0) {
        await uploadAttachmentFiles(
          targetBoardId,
          savedTaskId,
          allAttachmentPaths,
        );
        addedAttachmentsCount += allAttachmentPaths.length;
        for (const f of queuedClipboardFiles) {
          cleanupTempFile(f);
        }
        setQueuedClipboardFiles([]);
      }
      if (attachmentUrl.trim()) {
        await addUrlAttachment(
          savedTaskId,
          attachmentUrl.trim(),
          attachmentUrlTitle.trim() || undefined,
        );
        addedAttachmentsCount += 1;
      }

      const summaryParts: string[] = [];
      if (addedAttachmentsCount > 0) {
        summaryParts.push(
          tr(
            `${addedAttachmentsCount} attachment(s) added`,
            `已添加 ${addedAttachmentsCount} 个附件`,
          ),
        );
      }
      if (subtaskTitles.length > 0) {
        summaryParts.push(
          tr(
            `${subtaskTitles.length} subtask(s) added`,
            `已添加 ${subtaskTitles.length} 个子任务`,
          ),
        );
      }

      await showToast({
        style: Toast.Style.Success,
        title: task
          ? tr("Task updated", "任务已更新")
          : tr("Task published", "任务已发布"),
        message: summaryParts.length > 0 ? summaryParts.join(", ") : undefined,
      });
      onSuccess?.();

      if (openSubtasksAfter) {
        push(
          <SubtasksView
            boardId={targetBoardId}
            task={{ id: savedTaskId, title: savedTaskTitle }}
          />,
        );
      } else {
        pop();
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: task
          ? tr("Failed to update task", "更新任务失败")
          : tr("Failed to publish task", "发布任务失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const canApplyInlineLabel =
    numericBoardId > 0 &&
    (labelEditTarget !== "__new__" || labelTextInput.trim().length > 0);
  const labelActionAsPrimary = isLabelFieldFocused && canApplyInlineLabel;
  const labelActionTitle =
    labelEditTarget === "__new__"
      ? tr("Add & Select Label", "新增标签并选中")
      : tr("Save Label Changes", "保存标签文字与颜色");

  return (
    <Form
      isLoading={
        isSubmitting ||
        loadingBoards ||
        loadingStages ||
        loadingMembers ||
        loadingLabels ||
        loadingTask
      }
      navigationTitle={
        task
          ? `${tr("Edit Task", "编辑任务")} · ${task.title}`
          : tr("Publish New Task", "发布新任务")
      }
      actions={
        <ActionPanel>
          {labelActionAsPrimary && (
            <Action
              title={labelActionTitle}
              icon={Icon.Tag}
              shortcut={{ modifiers: [], key: "return" }}
              onAction={handleSaveInlineLabelNow}
            />
          )}
          <Action.SubmitForm
            title={
              task
                ? tr("Save Changes", "保存修改")
                : tr("Publish Task", "发布任务")
            }
            icon={Icon.Check}
            shortcut={{ modifiers: ["cmd"], key: "return" }}
            onSubmit={() => submitTask(false)}
          />
          {!labelActionAsPrimary && numericBoardId > 0 && (
            <Action
              title={labelActionTitle}
              icon={Icon.Tag}
              shortcut={{ modifiers: ["cmd"], key: "l" }}
              onAction={handleSaveInlineLabelNow}
            />
          )}
          <Action
            title={
              task
                ? tr("Save & Manage Subtasks", "保存并管理子任务详情")
                : tr("Publish & Manage Subtasks", "发布并继续编辑子任务")
            }
            icon={Icon.CheckList}
            shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
            onAction={() => submitTask(true)}
          />
          <Action
            title={tr("Attach Clipboard Image", "粘贴剪贴板图片作为附件")}
            icon={Icon.Image}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={handleQueueClipboardAttachment}
          />
          {task && numericBoardId > 0 && (
            <Action.Push
              title={tr("Manage Existing Attachments", "管理已有附件")}
              icon={Icon.Paperclip}
              shortcut={{ modifiers: ["cmd"], key: "u" }}
              target={<AttachmentsView boardId={numericBoardId} task={task} />}
            />
          )}
          {task && numericBoardId > 0 && (
            <Action.Push
              title={tr("Manage Subtasks & Groups", "管理已有子任务组与子任务")}
              icon={Icon.List}
              shortcut={{ modifiers: ["cmd"], key: "s" }}
              target={<SubtasksView boardId={numericBoardId} task={task} />}
            />
          )}
          {numericBoardId > 0 && labelEditTarget !== "__new__" && (
            <Action
              title={tr(
                "Delete Selected Board Label",
                "删除下方选中的看板标签",
              )}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={handleDeleteSelectedBoardLabel}
            />
          )}
          {numericBoardId > 0 && (
            <Action.Push
              title={tr("Add WordPress User to Board", "添加网站成员到看板")}
              icon={Icon.AddPerson}
              shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
              target={
                <AddBoardMemberView
                  boardId={numericBoardId}
                  existingMemberIds={boardMembers.map((m) => Number(m.ID))}
                  onAdded={(memberId) => {
                    revalidateMembers();
                    setAssigneeIds((prev) =>
                      prev.includes(String(memberId))
                        ? prev
                        : [...prev, String(memberId)],
                    );
                  }}
                />
              }
            />
          )}
          {task && (
            <Action
              title={tr("Refresh Members & Labels", "刷新看板成员与标签")}
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={() => {
                revalidateMembers();
                revalidateLabels();
                revalidateGroups();
                revalidateAttachments();
              }}
            />
          )}
        </ActionPanel>
      }
    >
      {!task && (
        <Form.Dropdown
          id="boardId"
          title={tr("Board", "看板")}
          value={boardId}
          onChange={handleBoardChange}
        >
          {boards.map((b) => (
            <Form.Dropdown.Item
              key={b.id}
              value={String(b.id)}
              title={b.title}
            />
          ))}
        </Form.Dropdown>
      )}
      {!task && (
        <Form.Dropdown
          id="stageId"
          title={tr("Stage", "阶段")}
          value={stageId}
          onChange={setStageId}
        >
          {stages.map((s) => (
            <Form.Dropdown.Item
              key={s.id}
              value={String(s.id)}
              title={s.title}
            />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField
        id="title"
        title={tr("Task Title", "任务标题")}
        placeholder={tr("What needs to be done?", "需要完成什么？")}
        value={title}
        onChange={setTitle}
      />
      <Form.Dropdown
        id="priority"
        title={tr("Priority", "优先级")}
        value={priority}
        onChange={(val) => setPriority(val as TaskPriority)}
      >
        <Form.Dropdown.Item value="" title={tr("None", "无")} />
        <Form.Dropdown.Item value="low" title={tr("Low", "低 (Low)")} />
        <Form.Dropdown.Item
          value="medium"
          title={tr("Medium", "中 (Medium)")}
        />
        <Form.Dropdown.Item value="high" title={tr("High", "高 (High)")} />
        <Form.Dropdown.Item
          value="urgent"
          title={tr("Urgent", "紧急 (Urgent)")}
        />
      </Form.Dropdown>
      <Form.TextArea
        id="description"
        title={tr("Description", "描述")}
        placeholder={tr("Markdown description…", "Markdown 描述…")}
        value={description}
        onChange={setDescription}
      />

      <Form.Separator />

      <Form.TagPicker
        id="assignees"
        title={tr("Assignees", "负责人")}
        placeholder={tr(
          "Select board members (⇧⌘U to add WP users)",
          "多选看板成员（⇧⌘U 可添加新成员到看板）",
        )}
        value={assigneeIds}
        onChange={setAssigneeIds}
      >
        {boardMembers.map((m) => (
          <Form.TagPicker.Item
            key={m.ID}
            value={String(m.ID)}
            title={m.display_name}
            icon={Icon.Person}
          />
        ))}
      </Form.TagPicker>
      <Form.TagPicker
        id="labels"
        title={tr("Labels", "标签（多选）")}
        placeholder={tr("Select board labels", "多选看板已有标签")}
        value={labelIds}
        onChange={setLabelIds}
      >
        {boardLabels.map((l) => (
          <Form.TagPicker.Item
            key={l.id}
            value={String(l.id)}
            title={l.title || tr("(Color-only)", "(无文字标签)")}
            icon={{ source: Icon.CircleFilled, tintColor: l.bg_color }}
          />
        ))}
      </Form.TagPicker>
      <Form.Dropdown
        id="labelEditTarget"
        title={tr("Change or Add Label", "更改或添加标签")}
        value={labelEditTarget}
        onChange={handleLabelTargetChange}
      >
        <Form.Dropdown.Item
          value="__new__"
          title={tr("+ Add New Label", "+ 新增标签")}
          icon={Icon.PlusCircle}
        />
        {boardLabels.length > 0 && (
          <Form.Dropdown.Section
            title={tr(
              "Edit Existing Label Inline",
              "编辑已有标签（选后直接改文字/颜色）",
            )}
          >
            {boardLabels.map((l) => (
              <Form.Dropdown.Item
                key={l.id}
                value={String(l.id)}
                title={l.title || tr("(Color-only)", "(无文字标签)")}
                icon={{ source: Icon.CircleFilled, tintColor: l.bg_color }}
              />
            ))}
          </Form.Dropdown.Section>
        )}
      </Form.Dropdown>
      <Form.TextField
        id="labelTextInput"
        title={
          labelEditTarget === "__new__"
            ? tr("New Label Text", "新标签文字")
            : tr("Edit Label Text", "编辑标签文字")
        }
        placeholder={
          labelEditTarget === "__new__"
            ? tr(
                "Label name(s), comma-separated; press Enter to add",
                "输入新标签文字（多个用逗号隔开），按 Enter 添加",
              )
            : tr(
                "Edit label text; press Enter to save",
                "修改标签文字，按 Enter 保存",
              )
        }
        value={labelTextInput}
        onChange={setLabelTextInput}
        onFocus={() => setIsLabelFieldFocused(true)}
        onBlur={() => setIsLabelFieldFocused(false)}
      />
      <Form.Dropdown
        id="labelColorPreset"
        title={tr("Label Color", "选择标签颜色")}
        value={labelColorPreset}
        onChange={setLabelColorPreset}
        onFocus={() => setIsLabelFieldFocused(true)}
        onBlur={() => setIsLabelFieldFocused(false)}
      >
        {COLOR_GROUPS.map((grp) => (
          <Form.Dropdown.Section key={grp} title={getLabelColorGroupTitle(grp)}>
            {LABEL_COLOR_PALETTE.filter((c) => c.group === grp).map((c) => (
              <Form.Dropdown.Item
                key={c.preset}
                value={c.preset}
                title={getLabelColorTitle(c)}
                icon={{ source: Icon.CircleFilled, tintColor: c.value }}
              />
            ))}
          </Form.Dropdown.Section>
        ))}
        <Form.Dropdown.Section title={tr("Custom", "自定义")}>
          <Form.Dropdown.Item
            value="__custom__"
            title={tr("+ Custom Color (#Hex)", "+ 自定义颜色 (#Hex)")}
            icon={Icon.EyeDropper}
          />
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {labelColorPreset === "__custom__" && (
        <Form.TextField
          id="labelCustomHex"
          title={tr("Custom Color (#Hex)", "自定义颜色 (#Hex)")}
          placeholder={tr(
            "e.g. #4bce97, Enter to save",
            "例如 #4bce97，按 Enter 保存",
          )}
          value={labelCustomHex}
          onChange={setLabelCustomHex}
          onFocus={() => setIsLabelFieldFocused(true)}
          onBlur={() => setIsLabelFieldFocused(false)}
        />
      )}

      <Form.Separator />

      <Form.DatePicker
        id="startDate"
        title={tr("Start Date", "开始日期")}
        value={startDate}
        onChange={setStartDate}
      />
      <Form.DatePicker
        id="dueDate"
        title={tr("Due Date", "截止日期")}
        value={dueDate}
        onChange={setDueDate}
      />
      <Form.Dropdown
        id="reminderType"
        title={tr("Reminder (Pro)", "提醒设置（Pro）")}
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
          "留空则按提醒预设与截止日期自动计算",
        )}
        value={customRemindAt}
        onChange={setCustomRemindAt}
      />
      <Form.TextField
        id="estimatedTime"
        title={tr("Estimated Time", "预估工时")}
        placeholder={tr(
          "e.g. 1h 30m, 1.5h, or 90 (min); 0 or blank to clear",
          "例如 1h 30m、1.5h 或 90（分钟）；填 0 或留空清除",
        )}
        value={estimatedTimeStr}
        onChange={setEstimatedTimeStr}
      />

      <Form.Separator />

      {isEditing && existingAttachments.length > 0 && (
        <Form.Description
          title={tr("Existing Attachments", "已有附件")}
          text={tr(
            `${existingAttachments.length} attachment(s): ${existingAttachments
              .slice(0, 5)
              .map((a) => a.title || a.full_url)
              .join(
                ", ",
              )}${existingAttachments.length > 5 ? "…" : ""} (⌘U to manage)`,
            `共 ${existingAttachments.length} 个：${existingAttachments
              .slice(0, 5)
              .map((a) => a.title || a.full_url)
              .join(
                "、",
              )}${existingAttachments.length > 5 ? " 等" : ""}（按 ⌘U 查看或删除）`,
          )}
        />
      )}
      <Form.FilePicker
        id="attachmentFiles"
        title={tr("Attach Files (Pro)", "添加附件文件（Pro）")}
        info={tr(
          "Supports images, PDFs, documents, videos (multi-select)",
          "支持图片、PDF、文档、视频等多选上传",
        )}
        allowMultipleSelection
        value={attachmentFiles}
        onChange={setAttachmentFiles}
      />
      <Form.Description
        title={tr("Clipboard Image Attachment", "剪贴板图片附件")}
        text={
          queuedClipboardFiles.length > 0
            ? tr(
                `${queuedClipboardFiles.length} clipboard image(s) queued — will upload on submit (⇧⌘V to add more)`,
                `已暂存 ${queuedClipboardFiles.length} 张剪贴板图片，提交任务时将自动上传（可继续按 ⇧⌘V 添加）`,
              )
            : tr(
                "Press ⇧⌘V to queue a clipboard screenshot/image as an attachment",
                "按 ⇧⌘V 可将当前剪贴板截图/图片加入待上传附件",
              )
        }
      />
      <Form.TextField
        id="attachmentUrl"
        title={tr("Attach URL", "粘贴附件链接")}
        placeholder="https://example.com/..."
        value={attachmentUrl}
        onChange={setAttachmentUrl}
      />
      <Form.TextField
        id="attachmentUrlTitle"
        title={tr("Link Display Text", "链接显示文本")}
        placeholder={tr(
          "Optional (auto-fetches page title if blank)",
          "显示文本（选填，留空自动获取网页标题）",
        )}
        value={attachmentUrlTitle}
        onChange={setAttachmentUrlTitle}
      />

      <Form.Separator />

      {isEditing && existingGroups.length > 0 && (
        <Form.Dropdown
          id="subtaskGroupChoice"
          title={tr("Target Subtask Group", "目标子任务组")}
          value={subtaskGroupChoice}
          onChange={setSubtaskGroupChoice}
        >
          {existingGroups.map((g) => (
            <Form.Dropdown.Item
              key={g.id}
              value={String(g.id)}
              title={`${g.value} (${g.subtasks.length})`}
            />
          ))}
          <Form.Dropdown.Item
            value="__new__"
            title={tr("+ Create New Group…", "+ 新建子任务组…")}
          />
        </Form.Dropdown>
      )}
      <Form.TextField
        id="subtaskGroupName"
        title={
          isEditing && subtaskGroupChoice !== "__new__"
            ? tr("Rename Subtask Group (Optional)", "重命名子任务组（选填）")
            : tr("New Subtask Group Name", "新建子任务组名称")
        }
        placeholder={
          isEditing && subtaskGroupChoice !== "__new__"
            ? tr(
                "Leave blank to keep current name",
                "留空保持原分组名，填写则重命名该分组",
              )
            : tr(
                'Optional (defaults to "Subtasks" when adding subtasks below)',
                "选填；填写下方子任务时默认归入「子任务」",
              )
        }
        value={subtaskGroupName}
        onChange={setSubtaskGroupName}
      />
      <Form.TextArea
        id="subtaskTitles"
        title={tr("Add Subtasks (One per Line)", "添加子任务（每行一个）")}
        placeholder={
          isEditing
            ? tr(
                "One new subtask title per line; press ⌘S or ⇧⌘↵ to edit existing subtasks",
                "每行一个新子任务名称；编辑已有子任务请按 ⌘S 或 ⇧⌘↵",
              )
            : tr(
                "One subtask title per line (optional); or press ⇧⌘↵ to edit subtasks after publishing",
                "每行输入一个子任务名称（选填）；也可按 ⇧⌘↵ 发布后逐项编辑",
              )
        }
        value={subtaskTitlesText}
        onChange={setSubtaskTitlesText}
      />
      <Form.TextArea
        id="subtaskNote"
        title={tr("Subtask Notes", "子任务备注")}
        placeholder={tr(
          "Notes applied to the new subtasks above (optional)",
          "应用到上方新增子任务的备注（选填）",
        )}
        value={subtaskNote}
        onChange={setSubtaskNote}
      />
      <Form.DatePicker
        id="subtaskDueDate"
        title={tr("Subtask Due Date", "子任务截止时间")}
        value={subtaskDueDate}
        onChange={setSubtaskDueDate}
      />
      <Form.Dropdown
        id="subtaskReminderType"
        title={tr("Subtask Reminder", "子任务提醒设置")}
        value={subtaskReminderType}
        onChange={setSubtaskReminderType}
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
        id="subtaskCustomRemindAt"
        title={tr("Subtask Custom Reminder Time", "子任务自定义提醒时间")}
        value={subtaskCustomRemindAt}
        onChange={setSubtaskCustomRemindAt}
      />
      <Form.TagPicker
        id="subtaskAssignees"
        title={tr("Subtask Assignees", "子任务负责人")}
        placeholder={tr(
          "Assign members to the new subtasks above",
          "为上方新增子任务分配成员（可多选）",
        )}
        value={subtaskAssigneeIds}
        onChange={setSubtaskAssigneeIds}
      >
        {boardMembers.map((m) => (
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
