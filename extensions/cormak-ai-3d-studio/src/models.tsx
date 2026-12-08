import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Clipboard,
  Detail,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { useState } from "react";
import { api } from "./auth";
import { maxPhotoBytes, photo } from "./images";
import {
  AccountActions,
  Refresh,
  report,
  usePolling,
  useRemote,
} from "./session";
import { activeJob, cormakLink, InputError, message, type Job } from "./wire";

const labels: Record<Job["state"], string> = {
  queued: "Queued",
  starting: "Starting",
  running: "Generating",
  completed: "Ready",
  failed: "Failed · reservation released",
  cancelled: "Cancelled · reservation released",
};

function jobLabel(job: Job) {
  return (
    labels[job.state] +
    (activeJob(job) && job.progress != null ? ` · ${job.progress}%` : "")
  );
}

function modelTitle(job: Job) {
  return "3D Model " + job.id.slice(0, 8).toUpperCase();
}

type Asset = { url: string; mime_type: string };

async function signed(id: string, preview = false) {
  const asset = await api<Asset>(preview ? "preview" : "asset", { id });
  const url = new URL(asset.url);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !url.hostname.endsWith(".supabase.co") ||
    !/^\/storage\/v1\/object\/sign\/developer-studio\/[a-f0-9-]{36}\/[a-f0-9-]{36}(?:-preview)?$/.test(
      url.pathname,
    ) ||
    !url.pathname.endsWith("/" + id + (preview ? "-preview" : "")) ||
    asset.mime_type !== (preview ? "image/png" : "model/gltf-binary")
  )
    throw new InputError("Cormak returned an invalid file link.");
  return url.href;
}

async function readAsset(
  url: string,
  limit: number,
  timeout: number,
  error: string,
) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > limit
  )
    throw new InputError(error);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.length;
      if (total > limit) throw new InputError(error);
      chunks.push(next.value);
    }
    return Buffer.concat(chunks, total);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

async function modelPreview(id: string) {
  const image = photo(
    await readAsset(
      await signed(id, true),
      maxPhotoBytes,
      15_000,
      "The model preview could not be downloaded.",
    ),
  );
  return image.mime_type === "image/png"
    ? `data:image/png;base64,${image.data}`
    : "";
}

async function download(job: Job) {
  const toast = await showToast({
    title: "Downloading GLB",
    style: Toast.Style.Animated,
  });
  try {
    const bytes = await readAsset(
      await signed(job.id),
      48_000_000,
      75_000,
      "The model could not be downloaded or exceeds 48 MB.",
    );
    if (
      bytes.length < 20 ||
      bytes.toString("ascii", 0, 4) !== "glTF" ||
      bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length
    )
      throw new InputError("The download was not a complete GLB file.");
    const folder = join(homedir(), "Downloads");
    await mkdir(folder, { recursive: true });
    const file = join(folder, `cormak-${job.id}.glb`);
    await writeFile(file, bytes, { flag: "wx", mode: 0o600 }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "EEXIST")
          throw new InputError("This model already exists in Downloads.");
        throw error;
      },
    );
    toast.style = Toast.Style.Success;
    toast.title = "Saved GLB to Downloads";
    toast.primaryAction = {
      title: "Reveal in Finder",
      onAction: () => {
        void import("@raycast/api")
          .then(({ showInFinder }) => showInFinder(file))
          .catch(report);
      },
    };
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Download Failed";
    toast.message = message(error);
  }
}

function ModelActions({
  job,
  refresh,
  detail,
}: {
  job: Job;
  refresh: () => void;
  detail?: boolean;
}) {
  return (
    <>
      {!detail && (
        <Action.Push
          title="View Model"
          icon={Icon.Eye}
          target={<JobDetail id={job.id} initial={job} />}
        />
      )}
      {job.state === "completed" &&
        job.content_type === "model/gltf-binary" && (
          <>
            <Action
              title="Download Model"
              icon={Icon.Download}
              onAction={() => download(job)}
            />
            <Action
              title="Copy Download Link"
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
                  await Clipboard.copy(await signed(job.id), {
                    concealed: true,
                  });
                  await showToast({
                    title: "Private link copied",
                    message: "This link expires in five minutes.",
                  });
                } catch (error) {
                  await report(error);
                }
              }}
            />
          </>
        )}
      <Action.OpenInBrowser
        title="Open in Cormak"
        url={cormakLink("/integrations/raycast/models/" + job.id)}
      />
      {job.state === "queued" && (
        <Action
          title="Cancel Queued Job"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          onAction={async () => {
            const confirmed = await confirmAlert({
              title: "Cancel this queued model?",
              message:
                "Cormak will release the eligible credit reservation if the job is still queued.",
              primaryAction: {
                title: "Cancel Job",
                style: Alert.ActionStyle.Destructive,
              },
              dismissAction: { title: "Keep Job" },
            });
            if (!confirmed) return;
            try {
              await api("cancel", { id: job.id });
              refresh();
            } catch (error) {
              await report(error);
            }
          }}
        />
      )}
      <Refresh onAction={refresh} />
    </>
  );
}

export function JobDetail({ id, initial }: { id: string; initial?: Job }) {
  const remote = useRemote(
    async (jobId: string) => {
      const job = await api<Job>("status", { id: jobId });
      const preview = job.has_preview
        ? await modelPreview(job.id).catch(() => "")
        : "";
      return { job, preview };
    },
    [id],
  );
  const job = remote.value?.job ?? initial;
  const waitingForPreview =
    job?.state === "completed" &&
    !job.has_preview &&
    job.finished_at !== null &&
    Date.now() - Date.parse(job.finished_at) < 60_000;
  usePolling(
    remote.refresh,
    Boolean(job && (activeJob(job) || waitingForPreview)),
    remote.busy,
  );
  return (
    <Detail
      isLoading={remote.busy}
      navigationTitle={job ? modelTitle(job) : "Model Status"}
      markdown={[
        job ? `# ${modelTitle(job)}\n\n${jobLabel(job)}` : "# Model Status",
        remote.value?.preview
          ? `<img src="${remote.value.preview}" alt="Generated model preview" width="240" height="240" />`
          : "",
        job?.state === "completed"
          ? `GLB · ${job.credits_charged} AI credits charged`
          : "",
        job && activeJob(job)
          ? `${job.credits_quoted} AI credits reserved. You can close Raycast and return from My 3D Models.`
          : "",
        remote.error ? message(remote.error) : "",
      ]
        .filter(Boolean)
        .join("\n\n")}
      actions={
        <ActionPanel>
          {job ? (
            <ModelActions job={job} refresh={remote.refresh} detail />
          ) : (
            <Refresh onAction={remote.refresh} />
          )}
        </ActionPanel>
      }
    />
  );
}

export function ModelList({
  charges = false,
  navigationTitle,
}: {
  charges?: boolean;
  navigationTitle?: string;
}) {
  const [page, setPage] = useState(0);
  const remote = useRemote(
    (offset: number) => api<{ jobs: Job[] }>("jobs?offset=" + offset),
    [page * 50],
  );
  usePolling(remote.refresh, page === 0 && !charges, remote.busy);
  const jobs = remote.value?.jobs ?? [];
  const visible = charges
    ? jobs.filter((job) => job.credits_charged > 0)
    : jobs;
  const pageActions = (
    <>
      {page > 0 && (
        <Action
          title="Previous Page"
          icon={Icon.ChevronLeft}
          onAction={() => setPage(page - 1)}
        />
      )}
      {jobs.length === 50 && (
        <Action
          title="Next Page"
          icon={Icon.ChevronRight}
          onAction={() => setPage(page + 1)}
        />
      )}
    </>
  );
  return (
    <List
      isLoading={remote.busy}
      navigationTitle={navigationTitle}
      searchBarPlaceholder="Filter models on this page"
      actions={
        <ActionPanel>
          <Refresh onAction={remote.refresh} />
          {pageActions}
          <AccountActions />
        </ActionPanel>
      }
    >
      {visible.length === 0 && (
        <List.EmptyView
          icon={Icon.Box}
          title={
            remote.error
              ? "Couldn’t Load Models"
              : charges
                ? "No Charges on This Page"
                : "No Models Yet"
          }
          description={
            remote.error
              ? message(remote.error)
              : charges
                ? "Successful generations appear here after settlement."
                : "Start from Image to 3D, Multi-View to 3D, or Text to 3D."
          }
        />
      )}
      {remote.error && visible.length > 0 ? (
        <List.Item
          title="Couldn’t Refresh Models"
          subtitle={message(remote.error)}
          icon={Icon.ExclamationMark}
        />
      ) : null}
      {visible.map((job) => (
        <List.Item
          key={job.id}
          icon={job.state === "completed" ? Icon.CheckCircle : Icon.Box}
          title={modelTitle(job)}
          subtitle={jobLabel(job)}
          accessories={[
            {
              text: charges
                ? `${job.credits_charged} credits`
                : job.content_type === "model/gltf-binary"
                  ? "GLB"
                  : "",
            },
            { date: new Date(job.created_at) },
          ]}
          actions={
            <ActionPanel>
              <ModelActions job={job} refresh={remote.refresh} />
              {pageActions}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
