import { showFailureToast, usePromise } from "@raycast/utils";
import {
  Action,
  ActionPanel,
  confirmAlert,
  Alert,
  Color,
  Detail,
  environment,
  openExtensionPreferences,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  configuration,
  refresh,
  updateIndex,
  confirmRecognition,
} from "./runtime";
import { preferences } from "./preferences";
import { candidates, defaults } from "./settings";
import { MappingEditor, MappingList } from "./mapping-editor";
import { lookup, Mapping, readMappings, matchesTarget } from "./mappings";

import { indexRow, search, Row, recent } from "./search";
import { canShare, isPrivate, publicName, setPrivate } from "./privacy";
import { clearIndex, load, isUpdating } from "./storage";
import { defaultInfo, categories } from "./catalog";

function Details({ row }: { row: Row }) {
  const { name, info, path, source } = row;
  const [primary, secondary] = categories[info.cat].split("/");
  return (
    <Detail
      navigationTitle={name}
      markdown={`## ${info.zh.replace(/[\\[\]<>!]/g, "")}\n\n${info.desc.replace(/[\\[\]<>!]/g, "")}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="应用"
            text={name}
            icon={{ fileIcon: path }}
          />
          <Detail.Metadata.Label
            title="分类"
            text={primary + " › " + secondary}
          />
          <Detail.Metadata.Label title="资料来源" text={source || "本地词库"} />
          <Detail.Metadata.TagList title="搜索词">
            {[...new Set([...info.tags, ...defaultInfo(row).tags])].map((t) => (
              <Detail.Metadata.TagList.Item
                key={t}
                text={t}
                color={Color.Blue}
              />
            ))}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="位置" text={path} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.Open title="打开应用" target={path} />
          <Action.ShowInFinder path={path} title="在访达中显示" />
        </ActionPanel>
      }
    />
  );
}

function Filters({
  groups,
  value,
  onChange,
}: {
  groups: Map<string, Map<string, number>>;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <List.Dropdown
      tooltip="按分类筛选"
      value={value}
      onChange={onChange}
      filtering
    >
      <List.Dropdown.Item title="全部应用" value="" icon={Icon.AppWindow} />
      {[...groups]
        .sort(([a], [b]) => a.localeCompare(b, "zh"))
        .map(([primary, children]) => (
          <List.Dropdown.Section key={primary} title={primary}>
            <List.Dropdown.Item
              title={primary + " · 全部"}
              value={primary}
              icon={Icon.Folder}
            />
            {[...children]
              .sort(([a], [b]) => a.localeCompare(b, "zh"))
              .map(([sub, count]) => (
                <List.Dropdown.Item
                  key={sub}
                  title={sub + "  (" + count + ")"}
                  value={primary + "/" + sub}
                />
              ))}
          </List.Dropdown.Section>
        ))}
    </List.Dropdown>
  );
}

export default function FindApps() {
  const {
    data: settings,
    error: settingsError,
    revalidate,
  } = usePromise(preferences);
  const config = useMemo(
    () => configuration(settings ?? { ...defaults, recognition: "offline" }),
    [settings],
  );
  const [rows, setRows] = useState<Row[]>(
    () => load(environment.supportPath).rows,
  );
  const [privacyVersion, bumpPrivacy] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState(0);
  const [warning, setWarning] = useState<string>();
  const running = useRef(false);
  const active = useRef(true);
  const indexes = useRef(
    new WeakMap<Row, ReturnType<typeof indexRow> & { info: Row["info"] }>(),
  );
  const run = useCallback(
    async (manual = false, target?: string, approved?: Map<string, string>) => {
      if (running.current) {
        if (manual)
          await showToast({
            style: Toast.Style.Failure,
            title: approved
              ? "未发送识别请求，请在更新完成后重试"
              : "已有更新正在进行",
          });
        return;
      }
      running.current = true;
      setBusy(true);
      setWarning(undefined);
      try {
        if (manual && !approved) {
          const current = await revalidate();
          if (!current) return;
          const result = await updateIndex(current, true, (next, n) => {
            if (active.current) {
              setRows(next);
              setPending(n);
            }
          });
          if (active.current) {
            const failed = ["busy", "unavailable", "partial"].includes(
              result.state,
            );
            if (failed) setWarning(result.message);
            await showToast({
              style: failed ? Toast.Style.Failure : Toast.Style.Success,
              title: result.message,
            });
          }
          return;
        }
        const res = await refresh({
          engine: approved ? config.engine : undefined,
          approved,
          retry: manual,
          target,
          update: (next, n) => {
            if (active.current) {
              setRows(next);
              setPending(n);
            }
          },
        });
        if (!active.current) return;
        if (res.busy) {
          if (approved) {
            await showToast({
              style: Toast.Style.Failure,
              title: "索引正在更新，未发送识别请求",
              message: "更新完成后请重新选择 AI 识别。",
            });
            return;
          }
          // Another command owns the writer lock. Read its atomic checkpoints.
          while (active.current) {
            const snapshot = load(environment.supportPath);
            setRows(snapshot.rows);
            setWarning(snapshot.lastError);
            if (!isUpdating(environment.supportPath)) {
              setRows(load(environment.supportPath).rows);
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 1300));
          }
          return;
        }
        setWarning(res.lastError || config.warning);
        const message = res.lastError || config.warning;
        if (config.warning || manual)
          await showToast({
            style: message ? Toast.Style.Failure : Toast.Style.Success,
            title:
              message ||
              (approved
                ? "AI 已更新 " + res.generated + " 款应用"
                : "本机已索引 " + res.rows.length + " 款应用"),
            message: message
              ? "按 ⌘ K 检查设置或重新选择识别操作"
              : config.label,
          });
      } catch (error) {
        setWarning("扫描失败，按 ⌘ R 重试");
        if (active.current)
          await showFailureToast(error, { title: "扫描失败，已保留本地索引" });
      } finally {
        running.current = false;
        if (active.current) {
          setBusy(false);
          setPending(0);
        }
      }
    },
    [config, revalidate],
  );
  useEffect(() => {
    active.current = true;
    if (settings || settingsError) void run();
    return () => {
      active.current = false;
    };
  }, [run, settings, settingsError]);
  const items = useMemo(
    () =>
      rows.map((row) => {
        const old = indexes.current.get(row);
        if (old && old.info === row.info) return old;
        const indexed = { ...indexRow(row), info: row.info };
        indexes.current.set(row, indexed);
        return indexed;
      }),
    [rows],
  );
  const groups = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const { group } of items) {
      const [primary, secondary] = group.split("/");
      const children = map.get(primary) || new Map<string, number>();
      children.set(secondary, (children.get(secondary) || 0) + 1);
      map.set(primary, children);
    }
    return map;
  }, [items]);
  useEffect(() => {
    const [a, b] = filter.split("/");
    if (filter && (!groups.has(a) || (b && !groups.get(a)?.has(b))))
      setFilter("");
  }, [groups, filter]);
  const dir = environment.supportPath;
  const [entries, setEntries] = useState<Mapping[] | undefined>(() => {
    try {
      return readMappings(dir);
    } catch {
      return undefined;
    }
  });
  const mapping = entries && lookup(entries, query);
  const reviewing = !mapping && query.trim() === "待识别";
  const results = useMemo(() => {
    if (!reviewing) return search(items, query, filter, mapping);
    const eligible = candidates(dir, rows);
    return items.filter(({ row }) => eligible.has(row.path));
  }, [items, query, filter, mapping, reviewing, dir, rows, privacyVersion]);
  const blockedApps = useMemo(
    () => new Set(rows.filter((r) => isPrivate(dir, r)).map((r) => r.path)),
    [dir, rows, privacyVersion],
  );
  const recognize = async (single?: Row) => {
    if (!config.engine || busy) return;
    const approved = single
      ? new Map<string, string>(
          canShare(dir, single) ? [[single.path, publicName(single)!]] : [],
        )
      : candidates(dir, rows);
    if (!approved.size) {
      await showToast({ title: "没有可识别的未分类应用" });
      return;
    }
    const ok = await confirmRecognition(
      config.engine.destination || config.engine.name,
      approved,
    );
    if (ok) await run(true, single?.path, approved);
  };
  const manage = entries && (
    <Action.Push
      title="管理自定义映射"
      icon={Icon.Tag}
      target={
        <MappingList entries={entries} onChange={setEntries} apps={rows} />
      }
    />
  );
  const common = (
    <ActionPanel.Section>
      {manage}
      {filter && (
        <Action
          title="显示全部分类"
          icon={Icon.AppWindow}
          onAction={() => setFilter("")}
        />
      )}
      <Action
        title="刷新应用索引"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => run(true)}
      />
      {config.engine && (
        <Action
          title="AI 补全未分类应用（预览后发送）"
          icon={Icon.Stars}
          onAction={() => recognize()}
        />
      )}
      <Action
        title="识别服务与更新设置"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
      <Action
        title="清除本地索引"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        onAction={async () => {
          if (
            await confirmAlert({
              title: "清除本地索引和 AI 资料？",
              message:
                "保留自定义映射和禁止识别列表。下次扫描将在本机重建索引。",
              primaryAction: {
                title: "清除",
                style: Alert.ActionStyle.Destructive,
              },
            })
          ) {
            try {
              clearIndex(dir);
              setRows([]);
              setWarning(undefined);
              await showToast({ title: "已清除本地索引" });
            } catch (error) {
              await showFailureToast(error, {
                title: "索引正在更新或不可写，请稍后再试",
              });
            }
          }
        }}
      />
    </ActionPanel.Section>
  );
  const newCount = rows.filter((row) => recent(row)).length;
  const status = busy
    ? pending
      ? `${config.label} · 待识别 ${pending} 款`
      : "正在更新索引…"
    : warning === "部分应用无法识别，已保留原有资料"
      ? `${config.label} · ${rows.filter((r) => !r.source).length} 款使用本地资料`
      : warning ||
        (newCount
          ? `近 7 天新增 ${newCount} 款 · 搜「新装」查看`
          : config.label);
  return (
    <List
      isLoading={busy}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="搜功能、拼音或自定义关键词 · ⌘ ⇧ K 添加映射"
      searchBarAccessory={
        reviewing ? undefined : (
          <Filters groups={groups} value={filter} onChange={setFilter} />
        )
      }
    >
      {!entries ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="自定义映射读取失败"
          description="已暂停搜索以免打开错误的应用。请检查 user-mappings.json 后重新打开 zhapp。"
          actions={
            <ActionPanel>
              <Action.ShowInFinder title="查看数据目录" path={dir} />
            </ActionPanel>
          }
        />
      ) : mapping && !results.length ? (
        <List.EmptyView
          icon={Icon.Tag}
          title={"映射目标暂不可用 · " + mapping.name}
          description={
            "已保留「" +
            mapping.keyword +
            "」。选中其他应用后添加同一关键词即可重新指定。"
          }
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      ) : !mapping && query.trim().toLowerCase() === "zhset" ? (
        <List.Item
          title="识别与更新设置"
          subtitle="切换服务、自动更新和后台识别"
          icon={Icon.Gear}
          actions={
            <ActionPanel>
              <Action
                title="识别服务与更新设置"
                onAction={openExtensionPreferences}
              />
              {manage}
            </ActionPanel>
          }
        />
      ) : !results.length ? (
        <List.EmptyView
          icon={busy ? Icon.Clock : Icon.MagnifyingGlass}
          title={
            busy
              ? "正在查找应用…"
              : reviewing
                ? "没有待识别的应用"
                : query
                  ? "没有匹配的应用"
                  : "暂无可用应用"
          }
          description={
            warning ||
            (filter
              ? "清除分类筛选，或尝试其他关键词"
              : "新装了软件？按 ⌘ R 更新索引，或在 Raycast 搜 zhup")
          }
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      ) : (
        <List.Section
          title={`${results.length} 款应用`}
          subtitle={reviewing ? "待识别 · ⌘ K 可禁止识别，⌘ R 更新" : status}
        >
          {results.map(({ row, group }) => {
            const { path, info, name } = row;
            const blocked = blockedApps.has(row.path);
            const title = reviewing
              ? publicName(row)!
              : info.zh.toLowerCase().startsWith(name.toLowerCase())
                ? info.zh
                : name + " · " + info.zh;
            return (
              <List.Item
                key={path}
                id={path}
                title={{ value: title, tooltip: title + "\n" + path }}
                subtitle={{ value: info.desc, tooltip: info.desc }}
                icon={{ fileIcon: path }}
                accessories={[
                  ...(mapping && matchesTarget(mapping, row)
                    ? [
                        {
                          tag: { value: "自定义置顶", color: Color.Green },
                          tooltip: mapping.keyword,
                        },
                      ]
                    : []),
                  {
                    tag: { value: group.split("/")[1], color: Color.Blue },
                    tooltip:
                      group.replace("/", " › ") +
                      " · " +
                      (row.source || "本地词库"),
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Open title="打开应用" target={path} />
                    <Action.Push
                      title="查看功能和关键词"
                      icon={Icon.Sidebar}
                      target={<Details row={row} />}
                      shortcut={{ modifiers: ["cmd"], key: "i" }}
                    />
                    <Action.Push
                      title="添加自定义映射"
                      icon={Icon.Tag}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                      target={
                        <MappingEditor
                          entries={entries}
                          onChange={setEntries}
                          app={row}
                          query={query.trim()}
                        />
                      }
                    />
                    <Action.ShowInFinder
                      title="在访达中显示"
                      path={path}
                      shortcut={{ modifiers: ["cmd"], key: "f" }}
                    />
                    <Action
                      title={"筛选同类 · " + group.split("/")[1]}
                      icon={Icon.Folder}
                      onAction={() => setFilter(group)}
                    />
                    <Action
                      title={
                        blocked
                          ? "解除此应用的 AI 禁用标记"
                          : "禁止 AI 识别此应用"
                      }
                      icon={Icon.Lock}
                      onAction={async () => {
                        try {
                          setPrivate(dir, row, !blocked);
                          bumpPrivacy((v) => v + 1);
                          await showToast({
                            title: blocked
                              ? "已解除标记"
                              : "已禁止 AI 识别同名应用",
                          });
                        } catch (error) {
                          await showFailureToast(error, {
                            title: "无法更改隐私设置",
                          });
                        }
                      }}
                    />
                    {config.engine && !blocked && publicName(row) && (
                      <Action
                        title="AI 识别此应用（预览后发送）"
                        icon={Icon.Stars}
                        onAction={() => recognize(row)}
                      />
                    )}
                    {common}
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
