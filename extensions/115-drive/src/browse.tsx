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
import { useEffect, useMemo, useState } from "react";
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
import type { QR, Session } from "./drive";
import { usePromise } from "@raycast/utils";
import { useFolderPages } from "./use-folder-pages";
import { displayError, reportFailure as report, sessionStore } from "./session";
import CloudDownload from "./cloud-download";
import DownloadTasks from "./download-tasks";
import { FilePreview } from "./preview";

const save = sessionStore.set;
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
  const { items, isLoading: busy, error: failure, pagination, revalidate } = useFolderPages(folder, getPage);
  const error = failure && displayError(failure);
  const refresh = <Action title="Refresh Folder" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />;
  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder="Filter loaded files…"
      isLoading={busy}
      pagination={
        pagination && !error ? { ...pagination, pageSize: 50, hasMore: pagination.hasMore && !busy } : undefined
      }
    >
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.Folder}
        title={busy ? "Loading Folder…" : (error ?? "This Folder Is Empty")}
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
                  icon={Icon.Folder}
                  title="Open Folder"
                  target={
                    <Browsing title={title + " / " + item.name} folder={item.id} method={method} getPage={getPage} />
                  }
                />
              ) : (
                <>
                  <Action.Push
                    title="Preview File"
                    icon={Icon.Eye}
                    target={
                      <FilePreview
                        entry={item}
                        folder={folder}
                        load={(signal) => withSession(method, (session) => readPreview(session, item, signal))}
                      />
                    }
                  />
                  <Action.CopyToClipboard title="Copy File Name" content={item.name} />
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
  if (!current || current.method !== method) throw new DriveError("Your session changed. Return to Browse 115.", true);
  async function refresh(snapshot: Extract<Session, { method: "open" }>) {
    const key = snapshot.refresh;
    let pending = refreshing.get(key);
    if (!pending) {
      pending = (async () => {
        const actual = await sessionStore.get();
        if (actual?.method !== "open") throw new DriveError("Your session changed. Return to Browse 115.", true);
        if (actual.refresh !== key) return actual;
        const next = await renewSession(actual);
        if (!(await sessionStore.afterRefresh(key, next)))
          throw new DriveError("Your session changed. Return to Browse 115.", true);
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
      await showToast({ style: Toast.Style.Success, title: "Connected to 115" });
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
      navigationTitle={method === "open" ? "Import 115 Open Tokens" : "Import Cookie"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Verify and Save" onSubmit={submit} />
        </ActionPanel>
      }
    >
      {method === "cookie" ? (
        <Form.PasswordField
          id="cookie"
          title="115 Cookie"
          placeholder="UID=…; CID=…; SEID=…"
          info="Only enter your own web session. This form does not read your browser or clipboard. Web access allows folder creation and cloud downloads."
        />
      ) : (
        <>
          <Form.Description text="Use tokens authorized for this extension. Tokens are sent only to 115." />
          <Form.PasswordField id="access" title="Access Token" placeholder="Enter your 115 Open access token" />
          <Form.PasswordField id="refresh" title="Refresh Token" placeholder="Enter your 115 Open refresh token" />
        </>
      )}
    </Form>
  );
}

const qrWaiting =
  "Scan with the 115 mobile app and confirm on your phone. You may be signed out of another web session.";
function QRLogin({ done }: { done: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("Requesting a QR code from 115…");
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
      setStatus("The QR code timed out. Choose Refresh QR Code.");
    }, 150000);
    let scanned = false;
    let transientFailures = 0;
    setStatus("Requesting a QR code from 115…");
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
              setStatus("Confirmed on your phone. Choose Finish Sign-In to save this session.");
              return;
            }
            if (value < 0) {
              clearTimeout(expiry);
              setImage(undefined);
              setStatus("The QR code expired or was canceled. Choose Refresh QR Code.");
              return;
            }
            scanned ||= value === 1;
            setStatus(scanned ? "Code scanned. Confirm on your phone." : qrWaiting);
            pending = setTimeout(() => {
              void check();
            }, 2500);
          } catch (err) {
            if (cancelled || stop.signal.aborted) return;
            if (err instanceof DriveError && err.retryable) {
              transientFailures++;
              if (transientFailures >= 2) setStatus("Waiting for 115 to respond. You can still scan this code.");
              pending = setTimeout(
                () => {
                  void check();
                },
                Math.min(8000, 2500 * transientFailures),
              );
            } else {
              clearTimeout(expiry);
              setImage(undefined);
              setStatus(displayError(err) + " Choose Refresh QR Code to retry.");
            }
          }
        }
        pending = setTimeout(() => {
          void check();
        }, 2500);
      } catch (err) {
        if (!cancelled) {
          clearTimeout(expiry);
          setStatus(displayError(err) + " Choose Refresh QR Code to retry.");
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
      await showToast({ style: Toast.Style.Success, title: "Signed in to 115" });
    } catch (err) {
      setConfirmed(false);
      setStatus(displayError(err) + " Go back to scan a new code.");
      await report(err);
    } finally {
      setBusy(false);
    }
  }
  if (connected && connectedList)
    return <Browsing title="115 Files / Web Session" folder="0" method={connected.method} getPage={connectedList} />;
  return (
    <Detail
      navigationTitle="Sign In to 115"
      isLoading={busy}
      markdown={"# Sign In to 115\n\n" + status + (image ? "\n\n![115 sign-in QR code](" + image + ")" : "")}
      actions={
        <ActionPanel>
          {confirmed ? <Action title="Finish Sign-In" icon={Icon.Checkmark} onAction={finish} /> : null}
          <Action
            title="Refresh QR Code"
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
      navigationTitle="115 Web Session"
      markdown={
        "# Before You Sign In\n\nSigning in may end another 115 web session. This extension does not read browser cookies. It saves the new session only after you confirm on your phone and choose **Finish Sign-In**.\n\nPreviews read file content. Quick Look creates a temporary copy. Opening Add Cloud Download reads clipboard text once. Creating a folder and submitting a download each require your confirmation."
      }
      actions={
        <ActionPanel>
          <Action title="Generate QR Code" icon={Icon.ArrowRight} onAction={() => setStart(true)} />
        </ActionPanel>
      }
    />
  );
}

export default function Browse() {
  const { data: session, isLoading, revalidate: reload } = usePromise(sessionStore.get, [], { onError: report });
  const ready = !isLoading;
  const done = () => {
    void reload();
  };
  const label = session?.method === "open" ? "115 Open" : "Web Session";
  const getPage = useMemo(() => (session ? liveLister(session.method) : undefined), [session]);
  async function signOut() {
    if (
      !(await confirmAlert({
        icon: Icon.Logout,
        title: "Sign out of 115?",
        message:
          "This clears credentials in Raycast. Other devices stay signed in. Revoke remote access separately in 115.",
        primaryAction: { title: "Sign Out", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      await sessionStore.clear();
      await reload();
      await showToast({ style: Toast.Style.Success, title: "Signed Out of 115" });
    } catch (err) {
      await report(err);
    }
  }

  return (
    <List searchBarPlaceholder="Browse 115 Drive…" isLoading={!ready}>
      {ready && (
        <List.Item
          title={session ? "Browse Files" : "Connect to 115"}
          subtitle={session ? label : "Choose a sign-in method in Actions"}
          icon={session ? Icon.Folder : Icon.PersonCircle}
          actions={
            <ActionPanel>
              {session && getPage ? (
                <ActionPanel.Section title="Drive">
                  <Action.Push
                    icon={Icon.Folder}
                    title="Open Root Folder"
                    target={
                      <Browsing title={"115 Files / " + label} folder="0" method={session.method} getPage={getPage} />
                    }
                  />
                  {session.method === "cookie" ? (
                    <>
                      <Action.Push icon={Icon.Cloud} title="Add Cloud Download" target={<CloudDownload />} />
                      <Action.Push icon={Icon.List} title="View Download Tasks" target={<DownloadTasks />} />
                    </>
                  ) : null}
                </ActionPanel.Section>
              ) : null}
              <ActionPanel.Section title={session ? "Switch Account" : "Sign In"}>
                <Action.Push
                  icon={Icon.Camera}
                  title={session?.method === "cookie" ? "Sign in Again with QR Code" : "Sign in with QR Code"}
                  target={<QRIntro done={done} />}
                />
                <Action.Push
                  icon={Icon.Key}
                  title="Import Cookie"
                  target={<Credentials method="cookie" done={done} />}
                />
                <Action.Push
                  icon={Icon.Key}
                  title="Import 115 Open Tokens"
                  target={<Credentials method="open" done={done} />}
                />
              </ActionPanel.Section>
              {session ? (
                <ActionPanel.Section title="Current Session">
                  <Action title="Sign out of 115" icon={Icon.Logout} onAction={signOut} />
                </ActionPanel.Section>
              ) : null}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
