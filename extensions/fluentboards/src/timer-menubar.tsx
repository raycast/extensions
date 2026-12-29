import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ExtensionPreferences, getBoardPortalUrl } from "./api/client";
import { getUnreadNotificationCount } from "./api/extras";
import {
  formatMinutes,
  formatMinutesShort,
  formatTimeHM,
  truncate,
} from "./utils/format";
import { tr } from "./utils/i18n";
import { startTideFocus, stopTideFocus } from "./utils/tide";
import {
  calcElapsedMinutes,
  discardActiveTimer,
  getActiveTimer,
  stopActiveTimer,
} from "./utils/timer";

export default function Command() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const {
    data: timer,
    isLoading: loadingTimer,
    revalidate: revalidateTimer,
  } = useCachedPromise(async () => getActiveTimer(), []);

  const { data: unreadCount = 0, isLoading: loadingUnread } =
    useCachedPromise(async () => {
      try {
        return await getUnreadNotificationCount();
      } catch {
        return 0;
      }
    }, []);

  const elapsedMinutes = timer ? calcElapsedMinutes(timer.startedAt) : 0;

  let menuTitle: string | undefined;
  if (timer) {
    menuTitle = `${truncate(timer.taskTitle, 14)} ${formatMinutesShort(elapsedMinutes)}`;
  } else if (unreadCount > 0) {
    menuTitle = `${unreadCount}`;
  }

  return (
    <MenuBarExtra
      icon={timer ? Icon.Stopwatch : Icon.AppWindowGrid2x2}
      title={menuTitle}
      tooltip={
        timer
          ? tr(
              `FluentBoards Timing: ${timer.taskTitle} (${formatMinutes(elapsedMinutes)})`,
              `FluentBoards 计时中：${timer.taskTitle} (${formatMinutes(elapsedMinutes)})`,
            )
          : unreadCount > 0
            ? tr(
                `FluentBoards · ${unreadCount} unread notifications`,
                `FluentBoards · ${unreadCount} 条未读通知`,
              )
            : "FluentBoards Timer"
      }
      isLoading={loadingTimer || loadingUnread}
    >
      {timer ? (
        <MenuBarExtra.Section
          title={tr(
            `Running · Started ${formatTimeHM(new Date(timer.startedAt))}`,
            `正在计时 · 开始于 ${formatTimeHM(new Date(timer.startedAt))}`,
          )}
        >
          <MenuBarExtra.Item
            title={truncate(timer.taskTitle, 36)}
            subtitle={formatMinutes(elapsedMinutes)}
            icon={Icon.Stopwatch}
            onAction={() =>
              open(getBoardPortalUrl(timer.boardId, timer.taskId))
            }
          />
          <MenuBarExtra.Item
            title={
              prefs.tideIntegration
                ? tr(
                    "Stop Timer & Log Time (Quit Tide)",
                    "停止计时并记录工时（同时退出潮汐）",
                  )
                : tr("Stop Timer & Log Time", "停止计时并记录工时")
            }
            icon={Icon.Stop}
            onAction={async () => {
              await stopActiveTimer();
              revalidateTimer();
            }}
          />
          <MenuBarExtra.Item
            title={tr("Discard Active Timer", "丢弃当前计时（不提交）")}
            icon={Icon.XMarkCircle}
            onAction={async () => {
              await discardActiveTimer();
              revalidateTimer();
            }}
          />
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Section title={tr("Timer Idle", "计时器空闲")}>
          <MenuBarExtra.Item
            title={tr("Search Tasks & Start Timer…", "搜索任务并开始计时…")}
            icon={Icon.Play}
            onAction={() =>
              launchCommand({
                name: "search-tasks",
                type: LaunchType.UserInitiated,
              })
            }
          />
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title={tr("Quick Actions", "快捷面板")}>
        <MenuBarExtra.Item
          title={tr("Search Tasks & Timer", "搜索任务 & 计时")}
          icon={Icon.MagnifyingGlass}
          onAction={() =>
            launchCommand({
              name: "search-tasks",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title={tr("Dashboard", "仪表盘")}
          icon={Icon.BarChart}
          onAction={() =>
            launchCommand({
              name: "dashboard",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title={tr("Reports", "报表")}
          icon={Icon.LineChart}
          onAction={() =>
            launchCommand({
              name: "reports",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title={tr("Browse Boards & Tasks", "浏览看板与任务")}
          icon={Icon.AppWindowGrid2x2}
          onAction={() =>
            launchCommand({
              name: "browse-boards",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title={tr("Publish New Task", "发布新任务")}
          icon={Icon.Plus}
          onAction={() =>
            launchCommand({
              name: "create-task",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title={
            unreadCount > 0
              ? tr(
                  `Notifications (${unreadCount} unread)`,
                  `通知中心 (${unreadCount} 条未读)`,
                )
              : tr("Notifications", "通知中心")
          }
          icon={Icon.Bell}
          onAction={() =>
            launchCommand({
              name: "notifications",
              type: LaunchType.UserInitiated,
            })
          }
        />
      </MenuBarExtra.Section>

      {prefs.tideIntegration && (
        <MenuBarExtra.Section title={tr("Tide Focus Audio", "潮汐联动")}>
          <MenuBarExtra.Item
            title={tr("Start Tide Focus", "手动启动潮汐专注")}
            icon={Icon.SpeakerOn}
            onAction={() => startTideFocus()}
          />
          <MenuBarExtra.Item
            title={tr("Quit Tide", "退出潮汐")}
            icon={Icon.SpeakerOff}
            onAction={() => stopTideFocus()}
          />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}
