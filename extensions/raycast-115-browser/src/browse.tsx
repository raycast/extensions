import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cleanCookie,
  cleanToken,
  createQR,
  DriveError,
  exchangeQR,
  listLive,
  qrImage,
  qrStatus,
  renewSession,
  readPreview,
} from "./drive";
import type { Entry, QR, Session } from "./drive";
import { sessionStore } from "./session";
import CloudDownload from "./cloud-download";
import DownloadTasks from "./download-tasks";
import { FilePreview } from "./preview";

const save = sessionStore.set;
const displayError = (err: unknown) => (err instanceof DriveError ? err.message : "操作失败，请重试。");
const report = (err: unknown) => showToast({ style: Toast.Style.Failure, title: displayError(err) });

function Browsing({
  title,
  folder,
  method,
  getPage,
}: {
  title: string;
  folder: string;
  method: Session["method"];
  getPage: (id: string, start: number) => ReturnType<typeof listLive>;
}) {
  const [items, setItems] = useState<Entry[]>([]);
  const [next, setNext] = useState<number>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(true);
  const request = useRef(false);
  const mounted = useRef(false);
  const load = useCallback(
    async (offset: number) => {
      if (request.current) return;
      request.current = true;
      setError(undefined);
      setBusy(true);
      try {
        const result = await getPage(folder, offset);
        if (mounted.current) {
          setItems((old) =>
            offset
              ? Array.from(
                  new Map(
                    [...old, ...result.items].map((item) => [(item.folder ? "d:" : "f:") + item.id, item]),
                  ).values(),
                )
              : result.items,
          );
          setNext(result.next);
        }
      } catch (err) {
        if (mounted.current) {
          setError(displayError(err));
          setNext(undefined);
        }
      } finally {
        request.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [folder, getPage],
  );

  useEffect(() => {
    mounted.current = true;
    void load(0);
    return () => {
      mounted.current = false;
    };
  }, [load]);
  const refresh = <Action title="刷新目录" icon={Icon.ArrowClockwise} onAction={() => load(0)} />;
  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder="筛选已加载的文件…"
      isLoading={busy}
      pagination={
        next !== undefined
          ? {
              hasMore: !busy,
              onLoadMore: () => {
                void load(next);
              },
              pageSize: 50,
            }
          : undefined
      }
    >
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.Folder}
        title={busy ? "正在读取目录" : (error ?? "这个文件夹是空的")}
        actions={<ActionPanel>{refresh}</ActionPanel>}
      />
      {error && items.length > 0 ? (
        <List.Item title={error} icon={Icon.ExclamationMark} actions={<ActionPanel>{refresh}</ActionPanel>} />
      ) : null}
      {items.map((item) => (
        <List.Item
          key={(item.folder ? "d:" : "f:") + item.id}
          title={item.name}
          icon={item.folder ? Icon.Folder : Icon.Document}
          accessories={
            item.size
              ? [
                  {
                    text: new Intl.NumberFormat("en", {
                      style: "unit",
                      unit: item.size < 1e6 ? "kilobyte" : "megabyte",
                      maximumFractionDigits: 1,
                    }).format(item.size / (item.size < 1e6 ? 1000 : 1e6)),
                  },
                ]
              : []
          }
          actions={
            <ActionPanel>
              {item.folder ? (
                <Action.Push
                  title="打开文件夹"
                  target={
                    <Browsing title={title + " / " + item.name} folder={item.id} method={method} getPage={getPage} />
                  }
                />
              ) : (
                <>
                  <Action.Push
                    title="预览文件"
                    icon={Icon.Eye}
                    target={
                      <FilePreview
                        entry={item}
                        folder={folder}
                        load={(signal) => withSession(method, (session) => readPreview(session, item, signal))}
                      />
                    }
                  />
                  <Action.CopyToClipboard title="复制文件名" content={item.name} />
                </>
              )}
              {refresh}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

const refreshing = new Map<string, Promise<Session>>();
async function withSession<T>(method: Session["method"], use: (session: Session) => Promise<T>): Promise<T> {
  const current = await sessionStore.get();
  if (!current || current.method !== method) throw new DriveError("插件的登录状态已变更，请返回首页。", true);
  async function refresh(snapshot: Extract<Session, { method: "open" }>) {
    const key = snapshot.refresh;
    let pending = refreshing.get(key);
    if (!pending) {
      pending = (async () => {
        const actual = await sessionStore.get();
        if (actual?.method !== "open") throw new DriveError("插件已退出或切换登录，请返回首页。", true);
        if (actual.refresh !== key) return actual;
        const next = await renewSession(actual);
        if (!(await sessionStore.afterRefresh(key, next)))
          throw new DriveError("插件的登录状态已变更，请返回首页。", true);
        return next;
      })().finally(() => {
        refreshing.delete(key);
      });
      refreshing.set(key, pending);
    }
    return pending;
  }
  if (current.method === "open" && current.expires && current.expires <= Date.now() + 30000)
    return use(await refresh(current));
  try {
    return await use(current);
  } catch (err) {
    if (!(err instanceof DriveError) || !err.auth || current.method !== "open") throw err;
    return use(await refresh(current));
  }
}

function liveLister(method: Session["method"]) {
  return (folder: string, offset: number) => withSession(method, (session) => listLive(session, folder, offset));
}

function Credentials({ method, done }: { method: Session["method"]; done: () => void }) {
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  async function submit(values: { cookie?: string; access?: string; refresh?: string }) {
    setBusy(true);
    try {
      const session: Session =
        method === "cookie"
          ? { method, cookie: cleanCookie(values.cookie ?? "") }
          : { method, access: cleanToken(values.access ?? ""), refresh: cleanToken(values.refresh ?? "") };
      // A credential is only committed after a read-only request succeeds.
      await listLive(session, "0", 0, 1);
      await save(session);
      done();
      pop();
      await showToast({ style: Toast.Style.Success, title: "已连接 115" });
    } catch (err) {
      await report(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Form
      enableDrafts={false}
      isLoading={busy}
      navigationTitle={method === "open" ? "导入 115 Open 授权" : "导入 Cookie"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="验证并保存" onSubmit={submit} />
        </ActionPanel>
      }
    >
      {method === "cookie" ? (
        <Form.PasswordField
          id="cookie"
          title="115 Cookie"
          placeholder="UID=…; CID=…; SEID=…"
          info="仅填你主动提供的会话。此表单不会自动读取浏览器或剪贴板。网页会话可用于新建文件夹和提交云下载。"
        />
      ) : (
        <>
          <Form.Description text="仅填明确获准供本扩展使用的令牌。不会复用其他应用的 App ID，也不会把令牌发给 115 以外的站点。" />
          <Form.PasswordField id="access" title="Access Token" />
          <Form.PasswordField id="refresh" title="Refresh Token" />
        </>
      )}
    </Form>
  );
}

const qrWaiting = "用 115 生活 App 扫码并在手机上确认。该会话可能让已有的 115 网页会话需要重新登录。";
function QRLogin({ done }: { done: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("正在向 115 请求二维码…");
  const [image, setImage] = useState<string>();
  const [session, setSession] = useState<QR>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState<Session>();
  const connectedList = useMemo(() => (connected ? liveLister(connected.method) : undefined), [connected]);
  useEffect(() => {
    let cancelled = false;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + 150000;
    const stop = new AbortController();
    const expiry = setTimeout(() => {
      if (cancelled) return;
      stop.abort();
      setImage(undefined);
      setStatus("二维码已超时，请选择「刷新二维码」。");
    }, 150000);
    let scanned = false;
    let transientFailures = 0;
    setStatus("正在向 115 请求二维码…");
    setImage(undefined);
    setSession(undefined);
    setConfirmed(false);
    async function begin() {
      try {
        const qr = await createQR();
        const png = await qrImage(qr);
        if (cancelled || stop.signal.aborted) return;
        setSession(qr);
        setImage("data:image/png;base64," + png.toString("base64"));
        setStatus(qrWaiting);
        async function check() {
          if (cancelled || stop.signal.aborted || Date.now() >= deadline) return;
          try {
            const value = await qrStatus(qr, stop.signal);
            if (cancelled || stop.signal.aborted) return;
            transientFailures = 0;
            if (value === 2) {
              clearTimeout(expiry);
              setImage(undefined);
              setConfirmed(true);
              setStatus("手机已确认。选择「完成登录」才会建立并保存这个 115 会话。");
              return;
            }
            if (value < 0) {
              clearTimeout(expiry);
              setImage(undefined);
              setStatus("二维码已过期或取消，请选择「刷新二维码」。");
              return;
            }
            scanned ||= value === 1;
            setStatus(scanned ? "已扫码，请在手机上确认。" : qrWaiting);
            pending = setTimeout(() => {
              void check();
            }, 2500);
          } catch (err) {
            if (cancelled || stop.signal.aborted) return;
            if (err instanceof DriveError && err.retryable) {
              transientFailures++;
              if (transientFailures >= 2) setStatus("暂未收到 115 的状态响应，正在重试。二维码还可以继续扫。");
              pending = setTimeout(
                () => {
                  void check();
                },
                Math.min(8000, 2500 * transientFailures),
              );
            } else {
              clearTimeout(expiry);
              setImage(undefined);
              setStatus(displayError(err) + " 可选择「刷新二维码」重试。");
            }
          }
        }
        pending = setTimeout(() => {
          void check();
        }, 2500);
      } catch (err) {
        if (!cancelled) {
          clearTimeout(expiry);
          setStatus(displayError(err) + " 可选择「刷新二维码」重试。");
        }
      }
    }
    void begin();
    return () => {
      cancelled = true;
      stop.abort();
      clearTimeout(expiry);
      if (pending) clearTimeout(pending);
    };
  }, [attempt]);
  async function finish() {
    if (!session || !confirmed || busy) return;
    setBusy(true);
    try {
      const credentials = await exchangeQR(session);
      await listLive(credentials, "0", 0, 1);
      await save(credentials);
      done();
      setConnected(credentials);
      await showToast({ style: Toast.Style.Success, title: "扫码登录成功" });
    } catch (err) {
      setConfirmed(false);
      setStatus(displayError(err) + " 返回后可重新扫码。");
      await report(err);
    } finally {
      setBusy(false);
    }
  }
  if (connected && connectedList)
    return <Browsing title="115 文件 / 网页会话" folder="0" method={connected.method} getPage={connectedList} />;
  return (
    <Detail
      navigationTitle="115 扫码登录"
      isLoading={busy}
      markdown={"# 115 扫码登录\n\n" + status + (image ? "\n\n![115 登录二维码](" + image + ")" : "")}
      actions={
        <ActionPanel>
          {confirmed ? <Action title="完成登录" icon={Icon.Checkmark} onAction={finish} /> : null}
          <Action
            title="刷新二维码"
            icon={Icon.ArrowClockwise}
            onAction={() => {
              if (!busy) setAttempt((n) => n + 1);
            }}
          />
        </ActionPanel>
      }
    />
  );
}

function QRIntro({ done }: { done: () => void }) {
  const [start, setStart] = useState(false);
  if (start) return <QRLogin done={done} />;
  return (
    <Detail
      navigationTitle="115 网页会话"
      markdown={
        "# 扫码前确认\n\n这是独立的 115 网页会话。115 可能会让你原有的网页会话退出。扩展不读取浏览器 Cookie。预览会读取文件内容，快速查看会创建临时副本。打开云下载时会读取一次剪贴板文本。新建文件夹和提交云下载都需要你确认。只有你扫码确认并选择「完成登录」后，扩展才会保存会话。"
      }
      actions={
        <ActionPanel>
          <Action title="生成 115 二维码" icon={Icon.ArrowRight} onAction={() => setStart(true)} />
        </ActionPanel>
      }
    />
  );
}

export default function Browse() {
  const [session, setSession] = useState<Session>();
  const [ready, setReady] = useState(false);
  const reload = useCallback(async () => {
    try {
      setSession(await sessionStore.get());
    } catch (err) {
      await report(err);
    } finally {
      setReady(true);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const done = () => {
    void reload();
  };
  const label = session?.method === "open" ? "115 Open" : "网页会话";
  const getPage = useMemo(() => (session ? liveLister(session.method) : undefined), [session]);
  async function signOut() {
    if (
      !(await confirmAlert({
        icon: Icon.Logout,
        title: "从插件登出 115？",
        message: "只清除 Raycast 里的登录凭据，不会退出其他设备，也不会撤销 115 上的授权。",
        primaryAction: { title: "登出", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      await sessionStore.clear();
      await reload();
      await showToast({ style: Toast.Style.Success, title: "已从插件登出" });
    } catch (err) {
      await report(err);
    }
  }

  return (
    <List navigationTitle="Browse 115" searchBarPlaceholder="浏览 115 网盘…" isLoading={!ready}>
      {ready && (
        <List.Item
          title={session ? "浏览 115 文件" : "连接 115"}
          subtitle={session ? label : "未登录 · 在 Actions 选择登录方式"}
          icon={session ? Icon.Folder : Icon.PersonCircle}
          actions={
            <ActionPanel>
              {session && getPage ? (
                <ActionPanel.Section title="网盘">
                  <Action.Push
                    title="打开根目录"
                    target={
                      <Browsing title={"115 文件 / " + label} folder="0" method={session.method} getPage={getPage} />
                    }
                  />
                  {session.method === "cookie" ? (
                    <>
                      <Action.Push title="115 云下载" target={<CloudDownload />} />
                      <Action.Push title="115 下载任务" target={<DownloadTasks />} />
                    </>
                  ) : null}
                </ActionPanel.Section>
              ) : null}
              <ActionPanel.Section title={session ? "切换登录" : "登录方式"}>
                <Action.Push
                  title={session?.method === "cookie" ? "重新扫码登录" : "扫码登录（网页会话）"}
                  target={<QRIntro done={done} />}
                />
                <Action.Push title="导入 Cookie" target={<Credentials method="cookie" done={done} />} />
                <Action.Push title="导入 115 Open 令牌" target={<Credentials method="open" done={done} />} />
              </ActionPanel.Section>
              {session ? (
                <ActionPanel.Section title="当前会话">
                  <Action title="登出 115" icon={Icon.Logout} onAction={signOut} />
                </ActionPanel.Section>
              ) : null}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
