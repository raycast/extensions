import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Grid,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getBoardLabels } from "../api/boards";
import {
  addBoardMember,
  addLabelToTask,
  createBoardLabel,
  deleteBoardLabel,
  LabelColorInput,
  listBoardMembers,
  listSelectableUsers,
  removeLabelFromTask,
  SelectableUser,
  updateBoardLabel,
} from "../api/extras";
import { getTask, toggleTaskAssignee, updateTaskDates } from "../api/tasks";
import { Label, Task, WPUser } from "../api/types";
import {
  computeReminderPayload,
  findLabelColorPreset,
  formatDateTime,
  getLabelColorGroupTitle,
  getLabelColorTitle,
  getReminderOptions,
  LABEL_COLOR_PALETTE,
  LabelColorGroup,
  parseServerDate,
} from "../utils/format";
import { tr } from "../utils/i18n";

const COLOR_GROUPS: LabelColorGroup[] = ["bold", "soft", "strong"];

// ========== Task Dates & Reminder Form ==========
export function TaskDatesForm({
  boardId,
  task,
  onSuccess,
}: {
  boardId: number;
  task: Pick<
    Task,
    "id" | "title" | "started_at" | "due_at" | "reminder_type" | "remind_at"
  >;
  onSuccess?: () => void;
}) {
  const { pop } = useNavigation();
  const [startDate, setStartDate] = useState<Date | null>(
    parseServerDate(task.started_at),
  );
  const [dueDate, setDueDate] = useState<Date | null>(
    parseServerDate(task.due_at),
  );
  const [reminderType, setReminderType] = useState<string>(
    task.reminder_type ?? "",
  );
  const [customRemindAt, setCustomRemindAt] = useState<Date | null>(
    parseServerDate(task.remind_at),
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const reminder = computeReminderPayload(
        dueDate,
        reminderType,
        customRemindAt,
      );
      await updateTaskDates(boardId, task.id, {
        started_at: formatDateTime(startDate),
        due_at: formatDateTime(dueDate),
        reminder_type: reminder.reminder_type,
        remind_at: reminder.remind_at,
      });
      await showToast({
        style: Toast.Style.Success,
        title: tr("Dates & reminder updated", "日期与提醒已更新"),
      });
      onSuccess?.();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to update dates", "更新日期失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={`${tr("Dates & Reminder", "设置日期与提醒")} · ${task.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Save Dates & Reminder", "保存日期与提醒")}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          <Action
            title={tr("Clear Dates & Reminder", "清除日期与提醒")}
            icon={Icon.XMarkCircle}
            onAction={() => {
              setStartDate(null);
              setDueDate(null);
              setReminderType("");
              setCustomRemindAt(null);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description title={tr("Task", "任务")} text={task.title} />
      <Form.DatePicker
        id="started_at"
        title={tr("Start Date", "开始日期")}
        value={startDate}
        onChange={setStartDate}
      />
      <Form.DatePicker
        id="due_at"
        title={tr("Due Date", "截止日期")}
        value={dueDate}
        onChange={setDueDate}
      />
      <Form.Dropdown
        id="reminder_type"
        title={tr("Reminder Preset (Pro)", "提醒预设（Pro）")}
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
        id="remind_at"
        title={tr("Custom Reminder Time", "自定义提醒时间")}
        info={tr(
          "Leave blank to calculate from reminder preset and due date",
          "留空则按提醒预设与截止日期自动计算",
        )}
        value={customRemindAt}
        onChange={setCustomRemindAt}
      />
    </Form>
  );
}

// ========== Custom Hex Color Form ==========
function CustomHexColorForm({
  initialHex = "#4bce97",
  navigationTitle,
  onPick,
}: {
  initialHex?: string;
  navigationTitle?: string;
  onPick: (color: LabelColorInput) => Promise<void> | void;
}) {
  const { pop } = useNavigation();
  const [hex, setHex] = useState(initialHex);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const cleaned = hex.trim();
    if (!/^#[0-9a-fA-F]{3,8}$/.test(cleaned)) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Invalid color format", "颜色格式无效"),
        message: tr(
          "Enter a hex color like #4bce97",
          "请输入类似 #4bce97 的十六进制色值",
        ),
      });
      return;
    }
    setSubmitting(true);
    try {
      await onPick({ bgColor: cleaned, textColor: "#ffffff" });
      pop();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={
        navigationTitle ?? tr("Custom Label Color", "自定义标签颜色")
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Use This Color", "使用此颜色")}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="hex"
        title={tr("Background Color (#Hex)", "背景色 (#Hex)")}
        placeholder="#4bce97"
        value={hex}
        onChange={setHex}
      />
    </Form>
  );
}

// ========== 5x6 Visual Label Color Picker Grid ==========
export function LabelColorGridView({
  navigationTitle,
  selectedPreset,
  selectedHex,
  onSelectColor,
}: {
  navigationTitle?: string;
  selectedPreset?: string | null;
  selectedHex?: string | null;
  onSelectColor: (color: LabelColorInput) => Promise<void> | void;
}) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);

  const activePreset =
    selectedPreset || findLabelColorPreset(selectedHex)?.preset || "";

  async function pick(input: LabelColorInput) {
    setBusy(true);
    try {
      await onSelectColor(input);
      pop();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Grid
      columns={5}
      aspectRatio="16/9"
      inset={Grid.Inset.Small}
      isLoading={busy}
      navigationTitle={navigationTitle ?? tr("Choose Color", "选择颜色")}
      searchBarPlaceholder={tr(
        "Search color (e.g. Green, Soft Blue, Strong Red)…",
        "搜索颜色名称（如 绿色、浅蓝、深红）…",
      )}
    >
      <Grid.Section
        title={tr(
          "Choose Color (30 FluentBoards Presets)",
          "选择颜色（FluentBoards 30 色预设）",
        )}
      >
        {LABEL_COLOR_PALETTE.map((c) => {
          const isSelected = activePreset === c.preset;
          const colorTitle = getLabelColorTitle(c);
          return (
            <Grid.Item
              key={c.preset}
              title={isSelected ? `✓ ${colorTitle}` : colorTitle}
              subtitle={getLabelColorGroupTitle(c.group)}
              keywords={[c.en, c.zh, c.preset, c.group, c.value]}
              content={{ color: c.value }}
              actions={
                <ActionPanel>
                  <Action
                    title={tr(`Select ${colorTitle}`, `选择「${colorTitle}」`)}
                    icon={{ source: Icon.CircleFilled, tintColor: c.value }}
                    onAction={() => pick({ colorPreset: c.preset })}
                  />
                </ActionPanel>
              }
            />
          );
        })}
        <Grid.Item
          key="custom-hex"
          title={tr("+ Custom Color", "+ 自定义颜色")}
          subtitle={tr("Enter #Hex", "输入 #Hex")}
          keywords={["custom", "hex", "自定义", "+"]}
          content={{ source: Icon.PlusCircle, tintColor: Color.SecondaryText }}
          actions={
            <ActionPanel>
              <Action.Push
                title={tr("Enter Custom Hex Color", "输入自定义十六进制颜色")}
                icon={Icon.EyeDropper}
                target={
                  <CustomHexColorForm
                    initialHex={selectedHex || "#4bce97"}
                    onPick={async (input) => {
                      await onSelectColor(input);
                      pop();
                    }}
                  />
                }
              />
            </ActionPanel>
          }
        />
      </Grid.Section>
    </Grid>
  );
}

// ========== Create / Edit Label Form ==========
export function CreateLabelForm({
  boardId,
  label,
  initialTitle = "",
  onSuccess,
}: {
  boardId: number;
  label?: Label;
  initialTitle?: string;
  onSuccess: (saved?: Label) => void;
}) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState(label?.title ?? initialTitle);
  const matchedPreset =
    label?.settings?.color_preset ||
    findLabelColorPreset(label?.bg_color)?.preset ||
    "";
  const [colorPreset, setColorPreset] = useState<string>(
    matchedPreset || "green-bold",
  );
  const [customHex, setCustomHex] = useState<string>(
    !matchedPreset && label?.bg_color ? label.bg_color : "",
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const cleanedHex = customHex.trim();
    if (cleanedHex && !/^#[0-9a-fA-F]{3,8}$/.test(cleanedHex)) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Invalid custom color format", "自定义颜色格式无效"),
        message: tr(
          "Use a hex color such as #4bce97",
          "请使用如 #4bce97 的十六进制色值",
        ),
      });
      return;
    }

    const input: LabelColorInput = cleanedHex
      ? { label: title.trim(), bgColor: cleanedHex, textColor: "#ffffff" }
      : { label: title.trim(), colorPreset };

    setSubmitting(true);
    try {
      if (label) {
        const res = await updateBoardLabel(boardId, label.id, input);
        await showToast({
          style: Toast.Style.Success,
          title: tr("Label updated", "标签已更新"),
        });
        onSuccess(res.label);
      } else {
        const res = await createBoardLabel(boardId, input);
        await showToast({
          style: Toast.Style.Success,
          title: tr("Label created", "标签已创建"),
        });
        onSuccess(res.label);
      }
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: label
          ? tr("Failed to update label", "更新标签失败")
          : tr("Failed to create label", "创建标签失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={
        label
          ? `${tr("Edit Label", "编辑标签")} · ${label.title || tr("Untitled", "无文字")}`
          : tr("Create Board Label", "新建看板标签")
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={
              label
                ? tr("Save Label", "保存标签")
                : tr("Create Label", "创建标签")
            }
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          <Action.Push
            title={tr("Open 30-Color Grid Picker", "打开 30 色可视化调色盘")}
            icon={Icon.EyeDropper}
            shortcut={{ modifiers: ["cmd"], key: "k" }}
            target={
              <LabelColorGridView
                selectedPreset={customHex ? "" : colorPreset}
                selectedHex={customHex || undefined}
                onSelectColor={(picked) => {
                  if (picked.colorPreset) {
                    setColorPreset(picked.colorPreset);
                    setCustomHex("");
                  } else if (picked.bgColor) {
                    setCustomHex(picked.bgColor);
                  }
                }}
              />
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title={tr("Label Text", "标签文字")}
        placeholder={tr(
          "Label text (optional for color-only labels)",
          "输入标签文字（也可留空作为纯色标签）",
        )}
        value={title}
        onChange={setTitle}
      />
      <Form.Dropdown
        id="colorPreset"
        title={tr("Color Preset", "选择颜色（预设）")}
        value={colorPreset}
        onChange={(v) => {
          setColorPreset(v);
          setCustomHex("");
        }}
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
      </Form.Dropdown>
      <Form.TextField
        id="customHex"
        title={tr("Custom Color (Optional)", "自定义颜色 (选填)")}
        placeholder={tr(
          "e.g. #ff6b6b (leave blank to use preset; ⌘K for color grid)",
          "如 #ff6b6b（留空则使用上方预设颜色，⌘K 可开调色盘）",
        )}
        value={customHex}
        onChange={setCustomHex}
      />
    </Form>
  );
}

// ========== Labels Manager (Direct on an existing Task) ==========
export function TaskLabelsView({
  boardId,
  task,
  onChanged,
}: {
  boardId: number;
  task: Pick<Task, "id" | "title" | "labels">;
  onChanged?: () => void;
}) {
  const [searchText, setSearchText] = useState("");
  const {
    data: boardLabels = [],
    isLoading: loadingLabels,
    revalidate: revalidateLabels,
  } = useCachedPromise(async (bId: number) => getBoardLabels(bId), [boardId]);

  const {
    data: freshTask,
    isLoading: loadingTask,
    revalidate: revalidateTask,
  } = useCachedPromise(
    async (bId: number, tId: number) => getTask(bId, tId),
    [boardId, task.id],
  );

  const attachedIds = new Set(
    (freshTask?.labels ?? task.labels ?? []).map((l) => l.id),
  );
  const trimmedSearch = searchText.trim();
  const filteredLabels = trimmedSearch
    ? boardLabels.filter((l) =>
        (l.title || "").toLowerCase().includes(trimmedSearch.toLowerCase()),
      )
    : boardLabels;
  const exactMatch = trimmedSearch
    ? boardLabels.some(
        (l) => (l.title || "").toLowerCase() === trimmedSearch.toLowerCase(),
      )
    : true;

  async function handleToggle(label: Label) {
    const isAttached = attachedIds.has(label.id);
    try {
      if (isAttached) {
        await removeLabelFromTask(boardId, task.id, label.id);
      } else {
        await addLabelToTask(boardId, task.id, label.id);
      }
      await showToast({
        style: Toast.Style.Success,
        title: isAttached
          ? tr(
              `Removed label "${label.title || "Label"}"`,
              `已移除标签「${label.title || "标签"}」`,
            )
          : tr(
              `Added label "${label.title || "Label"}"`,
              `已添加标签「${label.title || "标签"}」`,
            ),
      });
      revalidateTask();
      onChanged?.();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to update label", "更新标签失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleQuickCreateAndAttach(
    title: string,
    color: LabelColorInput,
  ) {
    try {
      const res = await createBoardLabel(boardId, { ...color, label: title });
      if (res.label?.id) {
        await addLabelToTask(boardId, task.id, res.label.id);
      }
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          `Created & attached "${title || "Label"}"`,
          `已创建并添加标签「${title || "标签"}」`,
        ),
      });
      setSearchText("");
      revalidateLabels();
      revalidateTask();
      onChanged?.();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to create label", "创建并添加标签失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleRecolor(label: Label, color: LabelColorInput) {
    try {
      await updateBoardLabel(boardId, label.id, color);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Label color updated", "标签颜色已更新"),
      });
      revalidateLabels();
      revalidateTask();
      onChanged?.();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to update color", "更新颜色失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleDeleteLabel(label: Label) {
    const ok = await confirmAlert({
      title: tr(
        `Delete board label "${label.title || "Untitled"}"?`,
        `删除看板标签「${label.title || "无文字标签"}」？`,
      ),
      message: tr(
        "This will remove the label from all tasks on this board.",
        "删除后将从该看板的所有任务中移除此标签。",
      ),
      primaryAction: {
        title: tr("Delete", "删除"),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    try {
      await deleteBoardLabel(boardId, label.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Label deleted", "标签已删除"),
      });
      revalidateLabels();
      revalidateTask();
      onChanged?.();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete label", "删除标签失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={loadingLabels || loadingTask}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      navigationTitle={`${tr("Change or Add Labels", "更改或添加标签")} · ${task.title}`}
      searchBarPlaceholder={tr(
        "Search or add a new label…",
        "更改或添加标签（输入名称筛选或直接新建）…",
      )}
    >
      {trimmedSearch && !exactMatch && (
        <List.Section title={tr("Create & Attach", "快速新建并挂载到当前任务")}>
          <List.Item
            key="__quick_create__"
            title={tr(
              `Add New Label "${trimmedSearch}"`,
              `添加新标签「${trimmedSearch}」`,
            )}
            subtitle={tr(
              "Press Enter to pick a color from the 30-color palette",
              "按 Enter 打开 30 色调色盘选择颜色",
            )}
            icon={{ source: Icon.PlusCircle, tintColor: Color.Green }}
            actions={
              <ActionPanel>
                <Action.Push
                  title={tr(
                    `Pick Color & Create "${trimmedSearch}"`,
                    `选择颜色并创建「${trimmedSearch}」`,
                  )}
                  icon={Icon.EyeDropper}
                  target={
                    <LabelColorGridView
                      navigationTitle={tr(
                        `Color for "${trimmedSearch}"`,
                        `为「${trimmedSearch}」选择颜色`,
                      )}
                      onSelectColor={(color) =>
                        handleQuickCreateAndAttach(trimmedSearch, color)
                      }
                    />
                  }
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {filteredLabels.length === 0 && !loadingLabels && !trimmedSearch ? (
        <List.EmptyView
          title={tr("No labels on this board", "该看板暂无标签")}
          description={tr(
            "Type a name above or press ⌘N to create a new label",
            "直接输入名称或在菜单中按 ⌘N 创建新标签",
          )}
          actions={
            <ActionPanel>
              <Action.Push
                title={tr("Create Board Label", "新建看板标签")}
                icon={Icon.Plus}
                target={
                  <CreateLabelForm
                    boardId={boardId}
                    onSuccess={() => revalidateLabels()}
                  />
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={tr(
            `Board Labels (${filteredLabels.length}) · Enter to toggle`,
            `看板标签 (${filteredLabels.length}) · 回车多选`,
          )}
        >
          {filteredLabels.map((label) => {
            const attached = attachedIds.has(label.id);
            const presetMeta = findLabelColorPreset(
              label.settings?.color_preset || label.bg_color,
            );
            return (
              <List.Item
                key={label.id}
                title={label.title || tr("(Color-only label)", "(无文字标签)")}
                subtitle={
                  presetMeta
                    ? getLabelColorTitle(presetMeta)
                    : label.bg_color || undefined
                }
                icon={{
                  source: attached ? Icon.CheckCircle : Icon.CircleFilled,
                  tintColor: label.bg_color || presetMeta?.value || Color.Blue,
                }}
                accessories={[
                  attached
                    ? {
                        tag: {
                          value: tr("Selected", "已添加"),
                          color: Color.Green,
                        },
                      }
                    : { text: tr("Not added", "未添加") },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title={
                        attached
                          ? tr("Remove Label", "移除标签")
                          : tr("Add Label", "添加标签")
                      }
                      icon={attached ? Icon.MinusCircle : Icon.CheckCircle}
                      onAction={() => handleToggle(label)}
                    />
                    <Action.Push
                      title={tr(
                        "Change Color (30-Color Grid)",
                        "更换标签颜色（30 色调色盘）",
                      )}
                      icon={Icon.EyeDropper}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                      target={
                        <LabelColorGridView
                          navigationTitle={`${tr("Choose Color", "选择颜色")} · ${label.title || tr("Label", "标签")}`}
                          selectedPreset={label.settings?.color_preset}
                          selectedHex={label.bg_color}
                          onSelectColor={(color) => handleRecolor(label, color)}
                        />
                      }
                    />
                    <Action.Push
                      title={tr(
                        "Edit Label Text & Color",
                        "更改标签文字与颜色",
                      )}
                      icon={Icon.Pencil}
                      shortcut={{ modifiers: ["cmd"], key: "e" }}
                      target={
                        <CreateLabelForm
                          boardId={boardId}
                          label={label}
                          onSuccess={() => {
                            revalidateLabels();
                            revalidateTask();
                            onChanged?.();
                          }}
                        />
                      }
                    />
                    <Action.Push
                      title={tr("Create Board Label", "新建看板标签")}
                      icon={Icon.Plus}
                      shortcut={{ modifiers: ["cmd"], key: "n" }}
                      target={
                        <CreateLabelForm
                          boardId={boardId}
                          initialTitle={trimmedSearch}
                          onSuccess={async (created) => {
                            if (created?.id) {
                              await addLabelToTask(
                                boardId,
                                task.id,
                                created.id,
                              );
                            }
                            setSearchText("");
                            revalidateLabels();
                            revalidateTask();
                            onChanged?.();
                          }}
                        />
                      }
                    />
                    <Action
                      title={tr("Delete Board Label", "删除此看板标签")}
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => handleDeleteLabel(label)}
                    />
                    <Action
                      title={tr("Refresh", "刷新")}
                      icon={Icon.ArrowClockwise}
                      shortcut={{ modifiers: ["cmd"], key: "r" }}
                      onAction={() => {
                        revalidateLabels();
                        revalidateTask();
                      }}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

// ========== Add WordPress User to Board ==========
export function AddBoardMemberView({
  boardId,
  existingMemberIds = [],
  onAdded,
}: {
  boardId: number;
  existingMemberIds?: number[];
  onAdded?: (memberId: number) => void;
}) {
  const { pop } = useNavigation();
  const [searchText, setSearchText] = useState("");
  const {
    data: users = [],
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (bId: number, q: string) => listSelectableUsers(bId, q),
    [boardId, searchText],
    { keepPreviousData: true },
  );

  const memberSet = new Set(existingMemberIds);

  async function handleAdd(user: SelectableUser) {
    try {
      await addBoardMember(boardId, user.id, false);
      await showToast({
        style: Toast.Style.Success,
        title: tr(`Added ${user.name} to board`, `已将 ${user.name} 加入看板`),
      });
      onAdded?.(user.id);
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to add member", "添加成员失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      throttle
      navigationTitle={tr("Add WordPress User to Board", "添加网站用户到看板")}
      searchBarPlaceholder={tr(
        "Search WordPress users…",
        "搜索 WordPress 用户…",
      )}
    >
      {users.length === 0 && !isLoading ? (
        <List.EmptyView
          title={tr("No users found", "未找到可添加的用户")}
          description={tr(
            "Only board managers can search and add WordPress users",
            "仅看板管理员可检索并添加其他 WordPress 用户",
          )}
        />
      ) : (
        users.map((u) => {
          const alreadyIn = memberSet.has(u.id);
          return (
            <List.Item
              key={u.id}
              title={u.name}
              subtitle={u.email}
              icon={{
                source: alreadyIn ? Icon.CheckCircle : Icon.AddPerson,
                tintColor: alreadyIn ? Color.Green : Color.Blue,
              }}
              accessories={[
                alreadyIn
                  ? {
                      tag: {
                        value: tr("Board Member", "已在看板中"),
                        color: Color.Green,
                      },
                    }
                  : { tag: tr("Add", "可添加") },
              ]}
              actions={
                <ActionPanel>
                  {!alreadyIn && (
                    <Action
                      title={tr("Add to Board", "添加到看板成员")}
                      icon={Icon.AddPerson}
                      onAction={() => handleAdd(u)}
                    />
                  )}
                  <Action
                    title={tr("Refresh", "刷新")}
                    icon={Icon.ArrowClockwise}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}

// ========== Assignees Manager ==========
export function TaskAssigneesView({
  boardId,
  task,
  onChanged,
}: {
  boardId: number;
  task: Pick<Task, "id" | "title" | "assignees">;
  onChanged?: () => void;
}) {
  const {
    data: members = [],
    isLoading: loadingMembers,
    revalidate: revalidateMembers,
  } = useCachedPromise(async (bId: number) => listBoardMembers(bId), [boardId]);

  const {
    data: freshTask,
    isLoading: loadingTask,
    revalidate: revalidateTask,
  } = useCachedPromise(
    async (bId: number, tId: number) => getTask(bId, tId),
    [boardId, task.id],
  );

  const assignedIds = new Set(
    (freshTask?.assignees ?? task.assignees ?? []).map((u) => Number(u.ID)),
  );

  async function handleToggle(user: WPUser) {
    const isAssigned = assignedIds.has(Number(user.ID));
    try {
      await toggleTaskAssignee(boardId, task.id, Number(user.ID));
      await showToast({
        style: Toast.Style.Success,
        title: isAssigned
          ? tr(
              `Unassigned ${user.display_name}`,
              `已取消指派 ${user.display_name}`,
            )
          : tr(
              `Assigned to ${user.display_name}`,
              `已指派给 ${user.display_name}`,
            ),
      });
      revalidateTask();
      onChanged?.();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to update assignee", "更新负责人失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={loadingMembers || loadingTask}
      navigationTitle={`${tr("Assignees", "负责人管理")} · ${task.title}`}
      searchBarPlaceholder={tr("Search board members…", "搜索看板成员…")}
    >
      {members.map((member) => {
        const assigned = assignedIds.has(Number(member.ID));
        return (
          <List.Item
            key={member.ID}
            title={member.display_name}
            subtitle={member.user_email}
            icon={{
              source: assigned ? Icon.CheckCircle : Icon.Person,
              tintColor: assigned ? Color.Green : Color.SecondaryText,
            }}
            accessories={[
              assigned
                ? {
                    tag: {
                      value: tr("Assigned", "已指派"),
                      color: Color.Green,
                    },
                  }
                : { text: tr("Unassigned", "未指派") },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={
                    assigned
                      ? tr("Unassign Member", "取消指派")
                      : tr("Assign Member", "指派给此成员")
                  }
                  icon={assigned ? Icon.RemovePerson : Icon.AddPerson}
                  onAction={() => handleToggle(member)}
                />
                <Action.Push
                  title={tr(
                    "Add WordPress User to Board",
                    "添加网站用户到看板",
                  )}
                  icon={Icon.Plus}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                  target={
                    <AddBoardMemberView
                      boardId={boardId}
                      existingMemberIds={members.map((m) => Number(m.ID))}
                      onAdded={() => revalidateMembers()}
                    />
                  }
                />
                <Action
                  title={tr("Refresh", "刷新")}
                  icon={Icon.ArrowClockwise}
                  shortcut={{ modifiers: ["cmd"], key: "r" }}
                  onAction={() => {
                    revalidateMembers();
                    revalidateTask();
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
