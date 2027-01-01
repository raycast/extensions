import {
  Action,
  ActionPanel,
  Form,
  Detail,
  OAuth,
  LocalStorage,
  getPreferenceValues,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useRef, useState } from "react";
import { randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import path from "node:path";
import { token, rectangle, publicUrl } from "./api.mjs";
import { request } from "./transport.mjs";
import { createSession, oauthDiagnostic } from "./oauth.mjs";
import { taskQuery, refreshTaskResult } from "./task-query.mjs";
import { confirmedSubmission, resultSummary } from "./result-summary.mjs";
import { matchesSnapshot } from "./media-snapshot.mjs";
import { videoRegion } from "./video-region.mjs";
const region = "global";
const links = {
  home: "https://eraser.550wai.com/",
  key: "https://eraser.550wai.com/api/",
  purchase: "https://eraser.550wai.com/purchase/",
};
type Values = {
  action: string;
  files: string[];
  shareText: string;
  operationId: string;
  taskId: string;
  rectangle: string;
  confirmCharge: boolean;
};
const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  // Raycast 2.6.2 compares callback state using btoa(JSON.stringify(state)).
  // Keep this SDK state field ASCII; localized manifests and links stay regional.
  providerName: "550W Watermark & Text Eraser",
  providerId: `550w-${region}`,
  providerIcon: "icon.png",
});
const session = createSession({
  client: oauthClient,
  storage: LocalStorage,
  region,
});
type Auth = {
  mode: string;
  apiKey?: string;
  userNo?: string;
  region?: string;
  session?: typeof session;
};
function TaskResult({
  initial,
  query: initialQuery,
  auth,
  home,
  action,
  operation,
  uncertain = false,
}: {
  initial: unknown;
  query: ReturnType<typeof taskQuery>;
  auth: Auth;
  home: string;
  action: string;
  operation?: string;
  uncertain?: boolean;
}) {
  const [result, setResult] = useState(initial),
    [query, setQuery] = useState(initialQuery),
    [loading, setLoading] = useState(false);
  const pending = useRef(false);
  async function refresh() {
    if ((!query && !(operation && auth.mode === "oauth")) || pending.current)
      return;
    pending.current = true;
    setLoading(true);
    try {
      const next = await refreshTaskResult(
        action,
        query,
        operation,
        auth,
        request,
      );
      setResult(next.result);
      setQuery(next.query);
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Query Failed; Try Again",
      });
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }
  const summary = resultSummary(
    action === "receipt_query" && query
      ? query.endpoint === "imageWatermarkTaskDetail"
        ? "image"
        : "video"
      : action === "receipt_query" &&
          result &&
          typeof result === "object" &&
          "kind" in result
        ? String(result.kind)
        : action,
    result,
    query?.taskId,
  );
  const labels: Record<string, string> = {
    waiting: "Accepted — Waiting",
    preparing: "Preparing",
    processing: "Processing",
    security_checking: "Checking",
    success: "Completed",
    failed: "Processing Failed",
    rejected: "Request Rejected",
    expired: "Result Expired",
    unknown: "Status Unconfirmed",
  };
  const status = labels[summary.status] ?? labels.unknown;
  const guidance =
    uncertain && auth.mode === "api-key"
      ? "Submission outcome is unconfirmed. Keep the operation ID and check your task history on the website or contact support. Once you have a task ID, use Image Task or Video Task. Do not resubmit with a new ID; the API Key API has no operation receipt lookup."
      : summary.url
        ? "Your result is ready. Open it to view or download; opening a link does not confirm a saved file."
        : summary.status === "success"
          ? "Processing completed, but no valid result link is available. Check again or visit the website."
          : summary.failure
            ? "Review the failure details before continuing."
            : summary.status === "expired"
              ? "The result has expired. Visit the website for details."
              : "Acceptance is not completion. Check status manually without resubmitting.";
  return (
    <Detail
      isLoading={loading}
      markdown={"# " + status + "\n\n" + guidance}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title={"Status"} text={status} />
          {summary.taskId && (
            <Detail.Metadata.Label title={"Task ID"} text={summary.taskId} />
          )}
          {summary.failure && (
            <Detail.Metadata.Label
              title={"Failure Details"}
              text={summary.failure}
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {summary.url && (
            <Action.OpenInBrowser title={"Open Result"} url={summary.url} />
          )}
          {(query || (operation && auth.mode === "oauth")) && (
            <Action title={"Check Task Status"} onAction={refresh} />
          )}
          {summary.taskId && (
            <Action.CopyToClipboard
              title={"Copy Task ID"}
              content={summary.taskId}
            />
          )}
          <Action.OpenInBrowser title={"Web Processing"} url={home} />
          {operation && (
            <Action.CopyToClipboard
              title={"Copy Operation ID"}
              content={operation}
            />
          )}
          <ActionPanel.Section title={"Advanced"}>
            <Action.CopyToClipboard
              title={"Copy Response JSON"}
              content={JSON.stringify(result)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const home = links.home;
  const [busy, setBusy] = useState(false),
    [id, setId] = useState<string>(randomUUID());
  const [action, setAction] = useState("image");
  const pending = useRef(false);
  const { push } = useNavigation();
  async function submit(values: Values) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    let requested = false;
    let uploading = false;
    try {
      if (
        ["image", "video", "share"].includes(values.action) &&
        !values.confirmCharge
      )
        throw new Error("Confirm credit usage");
      const auth: Auth =
        prefs.authMode === "api-key"
          ? { mode: "api-key", apiKey: prefs.apiKey, userNo: prefs.userNo }
          : { mode: "oauth", region, session };
      if (auth.mode === "api-key") {
        if (!auth.apiKey?.trim() || !auth.userNo?.trim())
          throw new Error("Configure API Key and User No first");
      } else {
        await session.accessToken(false);
      }
      let result;
      if (values.action === "image" || values.action === "video") {
        token(values.operationId, values.action === "image" ? 64 : 128);
        if (values.files.length !== 1) throw new Error("Select one media file");
        const selected = values.files[0];
        if (
          !(
            values.action === "image"
              ? /\.(png|jpg|jpeg|webp)$/i
              : /\.(mp4|mov)$/i
          ).test(selected)
        )
          throw new Error("Unsupported file format");
        const handle = await open(selected, "r");
        let file;
        try {
          const metadata = await handle.stat();
          // This native UI deliberately caps buffered uploads at 200 MiB; larger videos use the website.
          if (
            !metadata.isFile() ||
            metadata.size < 1 ||
            metadata.size > (values.action === "image" ? 52428800 : 209715200)
          )
            throw new Error("File empty, invalid or too large. Use " + home);
          const bytes = new Uint8Array(metadata.size);
          let offset = 0;
          while (offset < bytes.length) {
            const read = await handle.read(
              bytes,
              offset,
              bytes.length - offset,
            );
            if (!read.bytesRead) throw new Error("Incomplete file");
            offset += read.bytesRead;
          }
          if (!(await matchesSnapshot(handle, metadata, bytes)))
            throw new Error("File changed during upload");
          file = new File([bytes], path.basename(selected));
        } finally {
          await handle.close();
        }
        if (values.action === "image") {
          requested = true;
          result = await request(
            "removeImageWatermark",
            auth,
            { operationId: values.operationId, sync: "false" },
            file,
          );
        } else if (auth.mode === "oauth") {
          if (values.rectangle?.trim())
            rectangle(
              values.rectangle,
              Number.MAX_SAFE_INTEGER,
              Number.MAX_SAFE_INTEGER,
            );
          requested = true;
          result = await request(
            "eraseVideo",
            auth,
            {
              operationId: token(values.operationId, 64),
              area: values.rectangle?.trim()
                ? JSON.parse(values.rectangle).join(",")
                : "0,0,0,0",
            },
            file,
          );
        } else {
          if (values.rectangle?.trim())
            rectangle(
              values.rectangle,
              Number.MAX_SAFE_INTEGER,
              Number.MAX_SAFE_INTEGER,
            );
          uploading = true;
          const uploaded = await request("uploadVideo", auth, {}, file);
          uploading = false;
          if (uploaded.code !== 200) result = uploaded;
          else {
            const { width, height, duration, videoUrl } = uploaded;
            if (
              ![width, height].every((v) => Number.isInteger(v) && v > 0) ||
              Math.max(width, height) > 1920 ||
              Math.min(width, height) > 1080 ||
              !Number.isFinite(duration) ||
              duration < 1 ||
              duration > 1800
            )
              throw new Error("Unsupported video metadata");
            const parameters = {
              videoUrl: publicUrl(videoUrl),
              width,
              height,
              duration,
              idempotencyKey: values.operationId,
              ...videoRegion(values.rectangle, width, height),
            };
            requested = true;
            result = await request("submitTask", auth, parameters);
          }
        }
      } else if (values.action === "share") {
        const urls = values.shareText.match(/https?:\/\/[^\s]+/g);
        if (urls?.length !== 1)
          throw new Error("Provide exactly one share URL");
        const parameters = {
          operationId: token(values.operationId, 64),
          videoUrl: publicUrl(urls[0].replace(/[，。；;！!）)】\]]+$/, "")),
        };
        requested = true;
        result = await request("removeVideoWatermark", auth, parameters);
      } else if (values.action === "receipt_query") {
        requested = true;
        result = await request("receipt", auth, {
          operationId: token(values.taskId, 64),
        });
      } else {
        if (!values.taskId.trim() || values.taskId.length > 128)
          throw new Error("Task ID required");
        requested = true;
        result = await request(
          values.action === "image_query"
            ? "imageWatermarkTaskDetail"
            : "taskDetail",
          auth,
          { taskId: values.taskId.trim() },
        );
      }
      const query = taskQuery(values.action, result, values.taskId);
      const confirmed = confirmedSubmission(values.action, result);
      const uncertain =
        ["image", "video", "share"].includes(values.action) &&
        !confirmed &&
        result?.code === 200;
      push(
        <TaskResult
          initial={result}
          query={query}
          auth={auth}
          home={home}
          action={values.action}
          uncertain={uncertain}
          operation={
            uncertain
              ? values.operationId
              : auth.mode === "oauth" && !query
                ? values.action === "receipt_query"
                  ? values.taskId
                  : values.operationId
                : undefined
          }
        />,
      );
      if (confirmed) setId(randomUUID());
    } catch (error) {
      if (requested && ["image", "video", "share"].includes(values.action)) {
        const auth: Auth =
          prefs.authMode === "api-key"
            ? { mode: "api-key", apiKey: prefs.apiKey, userNo: prefs.userNo }
            : { mode: "oauth", region, session };
        push(
          <TaskResult
            initial={{ code: 200, status: "unknown" }}
            query={undefined}
            auth={auth}
            home={home}
            action={values.action}
            operation={values.operationId}
            uncertain
          />,
        );
        return;
      }
      await showToast({
        style: Toast.Style.Failure,
        title: uploading
          ? "Video Upload Not Confirmed"
          : requested
            ? "Request Not Confirmed; Query Before Retrying"
            : "Check Input",
        message: uploading
          ? "No processing request was sent. Check the upload and select the file again; there is no processing task to query."
          : requested
            ? home
            : error instanceof Error
              ? error.message
              : "Invalid input",
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function authorize(disconnect = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (disconnect) await session.disconnect();
      else await session.accessToken(true);
      await showToast({
        style: Toast.Style.Success,
        title: disconnect ? "Disconnected" : "Connected",
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Authorization Not Confirmed",
        message: oauthDiagnostic(error),
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={"Submit"} onSubmit={submit} />
          {prefs.authMode !== "api-key" && (
            <>
              <Action
                title={"Connect 550W Account"}
                onAction={() => authorize()}
              />
              <Action
                title={"Disconnect Authorization"}
                onAction={() => authorize(true)}
              />
            </>
          )}
          {!busy && (
            <Action
              title={"New Operation"}
              onAction={() => {
                if (!pending.current) setId(randomUUID());
              }}
            />
          )}
          <Action.OpenInBrowser title={"Manage API Keys"} url={links.key} />
          <Action.OpenInBrowser title={"Credits"} url={links.purchase} />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          "550W Watermark & Text Eraser. " +
          "OAuth or API Key. Connect first for OAuth. Images: 50 MiB. Videos: 200 MiB. Full-frame erase by default; check status manually."
        }
      />
      <Form.Dropdown
        id="action"
        title={"Action"}
        value={action}
        onChange={setAction}
      >
        {[
          "Image Erase",
          "Video Erase",
          "Resolve Share Link",
          "Image Task",
          "Video Task",
        ].map((title, i) => (
          <Form.Dropdown.Item
            key={title}
            value={["image", "video", "share", "image_query", "video_query"][i]}
            title={title}
          />
        ))}
        {prefs.authMode !== "api-key" && (
          <Form.Dropdown.Item
            value="receipt_query"
            title={"Recover Original Operation"}
          />
        )}
      </Form.Dropdown>
      {["image", "video"].includes(action) && (
        <Form.FilePicker
          id="files"
          title={"Image or Video"}
          allowMultipleSelection={false}
          canChooseDirectories={false}
        />
      )}
      {action === "share" && (
        <>
          <Form.Description
            text={
              "Use Share in TikTok or X to copy a video or content share link."
            }
          />
          <Form.TextArea
            id="shareText"
            title={"Share Text or URL"}
            placeholder="https://…"
          />
        </>
      )}
      {!action.endsWith("_query") && (
        <Form.TextField
          id="operationId"
          title={"Stable Operation ID"}
          value={id}
          onChange={(value) => {
            if (!pending.current) setId(value);
          }}
        />
      )}
      {action.endsWith("_query") && (
        <Form.TextField
          id="taskId"
          title={
            action === "receipt_query" ? "Original Operation ID" : "Task ID"
          }
          placeholder={"ID used for the original submission"}
        />
      )}
      {action === "video" && (
        <Form.TextField
          id="rectangle"
          title={"Optional Rectangle"}
          placeholder="[x1,y1,x2,y2]"
        />
      )}
      {!action.endsWith("_query") && (
        <Form.Checkbox
          id="confirmCharge"
          label={"Approve Credit Usage"}
          defaultValue={false}
        />
      )}
    </Form>
  );
}
