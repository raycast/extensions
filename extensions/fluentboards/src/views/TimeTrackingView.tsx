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
import {
  deleteTimeTrack,
  listTimeTracks,
  logTime,
  setEstimatedTime,
  TimeTrack,
  updateTimeTrack,
} from "../api/time";
import { Task } from "../api/types";
import { formatDateYMD, formatMinutes, stripHtml } from "../utils/format";
import { tr } from "../utils/i18n";

interface LogTimeFormProps {
  boardId: number;
  task: Pick<Task, "id" | "title">;
  track?: TimeTrack;
  onSuccess?: () => void;
}

export function LogTimeForm({
  boardId,
  task,
  track,
  onSuccess,
}: LogTimeFormProps) {
  const { pop } = useNavigation();
  const initialMins = track?.billable_minutes ?? 30;
  const [hours, setHours] = useState(String(Math.floor(initialMins / 60)));
  const [minutes, setMinutes] = useState(String(initialMins % 60));
  const [date, setDate] = useState<Date | null>(
    track?.completed_at
      ? new Date(track.completed_at.replace(" ", "T"))
      : new Date(),
  );
  const [message, setMessage] = useState(stripHtml(track?.message) || "");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const h = Number(hours || "0");
    const m = Number(minutes || "0");
    if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || m < 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr(
          "Please enter valid hours and minutes",
          "请输入有效的小时和分钟数",
        ),
      });
      return;
    }
    const totalMinutes = Math.round(h * 60 + m);
    if (totalMinutes < 1) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Time must be at least 1 minute", "工时至少为 1 分钟"),
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        billable_minutes: totalMinutes,
        completed_at: formatDateYMD(date ?? new Date()),
        message: message.trim() || undefined,
      };
      if (track) {
        await updateTimeTrack(boardId, task.id, track.id, payload);
        await showToast({
          style: Toast.Style.Success,
          title: tr(
            `Updated time log to ${formatMinutes(totalMinutes)}`,
            `已更新工时为 ${formatMinutes(totalMinutes)}`,
          ),
        });
      } else {
        await logTime(boardId, task.id, payload);
        await showToast({
          style: Toast.Style.Success,
          title: tr(
            `Logged ${formatMinutes(totalMinutes)}`,
            `已记录 ${formatMinutes(totalMinutes)}`,
          ),
        });
      }
      onSuccess?.();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: track
          ? tr("Failed to update time log", "更新工时失败")
          : tr("Failed to log time", "记录工时失败"),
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
        track
          ? `${tr("Edit Time Log", "编辑工时")} · ${task.title}`
          : `${tr("Log Time", "记录工时")} · ${task.title}`
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={
              track
                ? tr("Save Changes", "保存修改")
                : tr("Log Time", "提交工时")
            }
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description title={tr("Task", "任务")} text={task.title} />
      <Form.TextField
        id="hours"
        title={tr("Hours", "小时")}
        placeholder="0"
        value={hours}
        onChange={setHours}
      />
      <Form.TextField
        id="minutes"
        title={tr("Minutes", "分钟")}
        placeholder="30"
        value={minutes}
        onChange={setMinutes}
      />
      <Form.DatePicker
        id="date"
        title={tr("Date", "日期")}
        type={Form.DatePicker.Type.Date}
        value={date}
        onChange={setDate}
      />
      <Form.TextArea
        id="message"
        title={tr("Work Notes", "工作描述")}
        placeholder={tr(
          "Description of work done (optional)",
          "此记录的工作描述（选填）",
        )}
        value={message}
        onChange={setMessage}
      />
    </Form>
  );
}

interface EstimateFormProps {
  boardId: number;
  task: Pick<Task, "id" | "title">;
  currentEstimatedMinutes?: number;
  onSuccess?: () => void;
}

export function EstimatedTimeForm({
  boardId,
  task,
  currentEstimatedMinutes = 0,
  onSuccess,
}: EstimateFormProps) {
  const { pop } = useNavigation();
  const [hours, setHours] = useState(
    String(Math.floor(currentEstimatedMinutes / 60)),
  );
  const [minutes, setMinutes] = useState(String(currentEstimatedMinutes % 60));
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const h = Number(hours || "0");
    const m = Number(minutes || "0");
    if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || m < 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr(
          "Please enter valid hours and minutes",
          "请输入有效的小时和分钟数",
        ),
      });
      return;
    }
    const total = Math.round(h * 60 + m);
    setSubmitting(true);
    try {
      await setEstimatedTime(boardId, task.id, total);
      await showToast({
        style: Toast.Style.Success,
        title:
          total > 0
            ? tr(
                `Estimated time set to ${formatMinutes(total)}`,
                `已设置预估工时 ${formatMinutes(total)}`,
              )
            : tr("Estimated time cleared", "已清除预估工时"),
      });
      onSuccess?.();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to set estimate", "设置预估工时失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={`${tr("Estimated Time", "预估工时")} · ${task.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Save Estimate", "保存预估工时")}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={tr("Tip", "提示")}
        text={tr(
          "Set both hours and minutes to 0 to clear the estimate.",
          "小时和分钟均填 0 可清除该任务的预估工时。",
        )}
      />
      <Form.TextField
        id="hours"
        title={tr("Estimated Hours", "预估小时")}
        placeholder="0"
        value={hours}
        onChange={setHours}
      />
      <Form.TextField
        id="minutes"
        title={tr("Estimated Minutes", "预估分钟")}
        placeholder="0"
        value={minutes}
        onChange={setMinutes}
      />
    </Form>
  );
}

export function TimeTracksView({
  boardId,
  task,
}: {
  boardId: number;
  task: Pick<Task, "id" | "title">;
}) {
  const { data, isLoading, revalidate } = useCachedPromise(
    async (bId: number, tId: number) => listTimeTracks(bId, tId),
    [boardId, task.id],
  );

  const tracks = data?.tracks ?? [];
  const estimated = data?.estimated_minutes ?? 0;
  const totalLogged = tracks.reduce(
    (sum, t) => sum + Number(t.billable_minutes || 0),
    0,
  );
  const progressText =
    estimated > 0
      ? `${Math.round((totalLogged / estimated) * 100)}% (${formatMinutes(totalLogged)} / ${formatMinutes(estimated)})`
      : formatMinutes(totalLogged);

  async function handleDelete(track: TimeTrack) {
    const ok = await confirmAlert({
      title: tr(
        `Delete this ${formatMinutes(track.billable_minutes)} time log?`,
        `删除这条 ${formatMinutes(track.billable_minutes)} 的工时记录？`,
      ),
      message: stripHtml(track.message) || track.completed_at?.slice(0, 10),
      primaryAction: {
        title: tr("Delete", "删除"),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    try {
      await deleteTimeTrack(boardId, task.id, track.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Time log deleted", "已删除工时记录"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete", "删除失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${tr("Time Tracking", "工时追踪")} · ${task.title}`}
      searchBarPlaceholder={tr("Filter time logs…", "筛选工时记录…")}
    >
      <List.Section title={tr("Summary", "汇总")}>
        <List.Item
          title={tr("Total Logged Time", "累计已记录工时")}
          subtitle={
            estimated > 0
              ? tr(
                  `Estimated ${formatMinutes(estimated)}`,
                  `预估 ${formatMinutes(estimated)}`,
                )
              : tr("No estimate set", "未设置预估工时")
          }
          icon={{ source: Icon.Clock, tintColor: Color.Blue }}
          accessories={[{ tag: { value: progressText, color: Color.Blue } }]}
          actions={
            <ActionPanel>
              <Action.Push
                title={tr("Log Time Manually", "手动记录工时")}
                icon={Icon.Plus}
                target={
                  <LogTimeForm
                    boardId={boardId}
                    task={task}
                    onSuccess={revalidate}
                  />
                }
              />
              <Action.Push
                title={tr("Set Estimated Time", "设置预估工时")}
                icon={Icon.Gauge}
                shortcut={{ modifiers: ["cmd"], key: "e" }}
                target={
                  <EstimatedTimeForm
                    boardId={boardId}
                    task={task}
                    currentEstimatedMinutes={estimated}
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
      </List.Section>

      <List.Section
        title={tr(`History (${tracks.length})`, `历史记录 (${tracks.length})`)}
      >
        {tracks.length === 0 && !isLoading ? (
          <List.Item
            title={tr("No time logs yet", "暂无工时记录")}
            subtitle={tr(
              "Press Enter to log your first entry",
              "按 Enter 添加第一条工时记录",
            )}
            icon={Icon.Calendar}
            actions={
              <ActionPanel>
                <Action.Push
                  title={tr("Log Time Manually", "手动记录工时")}
                  icon={Icon.Plus}
                  target={
                    <LogTimeForm
                      boardId={boardId}
                      task={task}
                      onSuccess={revalidate}
                    />
                  }
                />
                <Action.Push
                  title={tr("Set Estimated Time", "设置预估工时")}
                  icon={Icon.Gauge}
                  target={
                    <EstimatedTimeForm
                      boardId={boardId}
                      task={task}
                      currentEstimatedMinutes={estimated}
                      onSuccess={revalidate}
                    />
                  }
                />
              </ActionPanel>
            }
          />
        ) : (
          tracks.map((track) => (
            <List.Item
              key={track.id}
              title={formatMinutes(track.billable_minutes)}
              subtitle={
                stripHtml(track.message) || tr("No notes", "无工作描述")
              }
              icon={{ source: Icon.Stopwatch, tintColor: Color.Green }}
              accessories={[
                ...(track.user?.display_name
                  ? [{ text: track.user.display_name }]
                  : []),
                ...(track.completed_at
                  ? [{ tag: track.completed_at.slice(0, 10) }]
                  : []),
              ]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={tr("Edit Time Log", "编辑这条工时")}
                    icon={Icon.Pencil}
                    target={
                      <LogTimeForm
                        boardId={boardId}
                        task={task}
                        track={track}
                        onSuccess={revalidate}
                      />
                    }
                  />
                  <Action.Push
                    title={tr("Log New Time", "手动记录新工时")}
                    icon={Icon.Plus}
                    shortcut={{ modifiers: ["cmd"], key: "n" }}
                    target={
                      <LogTimeForm
                        boardId={boardId}
                        task={task}
                        onSuccess={revalidate}
                      />
                    }
                  />
                  <Action.Push
                    title={tr("Set Estimated Time", "设置预估工时")}
                    icon={Icon.Gauge}
                    shortcut={{ modifiers: ["cmd"], key: "e" }}
                    target={
                      <EstimatedTimeForm
                        boardId={boardId}
                        task={task}
                        currentEstimatedMinutes={estimated}
                        onSuccess={revalidate}
                      />
                    }
                  />
                  <Action
                    title={tr("Delete Time Log", "删除这条工时")}
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDelete(track)}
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
      </List.Section>
    </List>
  );
}
