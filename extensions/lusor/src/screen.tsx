import { LusorError, type Lusor, type LusorClient } from "@lusor/sdk";
import { Action, ActionPanel, Detail, environment, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { type FileHandle, mkdir, open, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { type ReactElement, useEffect, useRef, useState } from "react";
import {
  INTERACT_CAPTURE_TIMEOUT_MS,
  INTERACT_POLL_INTERVAL_MS,
  sleep,
  START_TIMEOUT_SECONDS,
  startDirectInteract,
  stopInteractBounded,
} from "./interact";
import {
  createAbortError,
  formatRelativeTime,
  isAbortError,
  isHttpsUrl,
  type Phone,
  redactText,
  requestError,
  workspaceKey,
} from "./lusor";
import { escapeMarkdownBlock, escapeMarkdownInline } from "./task-format";

export { START_TIMEOUT_SECONDS };
const MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024;
const DATA_IMAGE_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const EXCLUSIVE_CREATE_FLAGS = fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW;
const activePhoneCaptures = new Map<string, Promise<void>>();

type ScreenCapture = {
  revision: number;
  filePath: string;
  width?: number;
  height?: number;
  capturedAt: string;
};

type ExtractedScreenshot = {
  source: string;
  width?: number;
  height?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

function screenshotSourceFromRecord(record: Record<string, unknown>): ExtractedScreenshot | undefined {
  const candidates = [record.screenshot, record.image, record.dataUrl, record.url];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && (DATA_IMAGE_PATTERN.test(candidate) || isHttpsUrl(candidate))) {
      return {
        source: candidate,
        width: positiveInt(record.width),
        height: positiveInt(record.height),
      };
    }
  }
  return undefined;
}

export function extractScreenshotFromInteract(status: Lusor.InteractStatus): ExtractedScreenshot | undefined {
  if (typeof status.output === "string" && status.output.trim()) {
    try {
      const parsed: unknown = JSON.parse(status.output);
      if (Array.isArray(parsed)) {
        for (let i = parsed.length - 1; i >= 0; i -= 1) {
          const item = parsed[i];
          if (!isRecord(item)) continue;
          const found = screenshotSourceFromRecord(item);
          if (found) return found;
        }
      } else if (isRecord(parsed)) {
        const found = screenshotSourceFromRecord(parsed);
        if (found) return found;
      }
    } catch {
      if (DATA_IMAGE_PATTERN.test(status.output.trim()) || isHttpsUrl(status.output.trim())) {
        return { source: status.output.trim() };
      }
    }
  }

  const docShot = status.data?.screenshot;
  if (typeof docShot === "string" && (DATA_IMAGE_PATTERN.test(docShot) || isHttpsUrl(docShot))) {
    return { source: docShot };
  }
  const docShots = status.data?.screenshots;
  if (Array.isArray(docShots)) {
    for (let i = docShots.length - 1; i >= 0; i -= 1) {
      const candidate = docShots[i];
      if (typeof candidate === "string" && (DATA_IMAGE_PATTERN.test(candidate) || isHttpsUrl(candidate))) {
        return { source: candidate };
      }
    }
  }
  return undefined;
}

function detectImageExtension(bytes: Buffer): "png" | "jpg" | "webp" | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

async function resolveImageBytes(
  source: string,
  signal: AbortSignal | undefined,
): Promise<{ bytes: Buffer; ext: "png" | "jpg" | "webp" }> {
  const dataMatch = DATA_IMAGE_PATTERN.exec(source);
  if (dataMatch?.[2]) {
    const bytes = Buffer.from(dataMatch[2].replace(/\s+/g, ""), "base64");
    if (bytes.length === 0 || bytes.length > MAX_SCREENSHOT_BYTES) {
      throw new Error("The screenshot payload was empty or too large.");
    }
    const ext = detectImageExtension(bytes);
    if (!ext) throw new Error("Lusor returned an unsupported screenshot format.");
    return { bytes, ext };
  }

  if (!isHttpsUrl(source)) {
    throw new Error("Lusor returned an invalid screenshot URL.");
  }

  let response: Response;
  try {
    response = await fetch(source, { signal });
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw createAbortError();
    throw new Error("Couldn't download the phone screenshot.");
  }
  if (signal?.aborted) throw createAbortError();
  if (!response.ok || (response.url && !isHttpsUrl(response.url))) {
    throw new Error("Couldn't download the phone screenshot.");
  }
  const arrayBuffer = await response.arrayBuffer();
  if (signal?.aborted) throw createAbortError();
  const bytes = Buffer.from(arrayBuffer);
  if (bytes.length === 0 || bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new Error("The downloaded screenshot was empty or too large.");
  }
  const ext = detectImageExtension(bytes);
  if (!ext) throw new Error("Lusor returned an unsupported screenshot format.");
  return { bytes, ext };
}

function awaitWithAbort(promise: Promise<void>, signal: AbortSignal | undefined): Promise<void> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(createAbortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      },
      () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      },
    );
  });
}

async function removeFileQuietly(filePath: string | null): Promise<void> {
  if (!filePath) return;
  await unlink(filePath).catch(() => {});
}

export async function writeExclusiveScreenshotFile(filePath: string, bytes: Buffer): Promise<void> {
  let handle: FileHandle | undefined;
  let ownedFilePath: string | null = null;
  try {
    handle = await open(filePath, EXCLUSIVE_CREATE_FLAGS, 0o600);
    // INVARIANT: Record ownership as soon as exclusive creation succeeds, before writing any bytes.
    ownedFilePath = filePath;
    await handle.writeFile(bytes);
    await handle.close();
    handle = undefined;
  } catch (err) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    if (ownedFilePath) {
      await unlink(ownedFilePath).catch(() => {});
    }
    throw err;
  }
}

export async function capturePhoneScreen(params: {
  client: Pick<LusorClient, "startInteract" | "getInteractStatus" | "stopInteraction">;
  phoneId: string;
  revision: number;
  supportPath: string;
  signal: AbortSignal | undefined;
  isMounted: () => boolean;
  commitFile: (filePath: string) => void;
  releasePreviousFile?: () => Promise<void> | void;
  startTimeoutSeconds?: number;
}): Promise<ScreenCapture> {
  const {
    client,
    phoneId,
    revision,
    supportPath,
    signal,
    isMounted,
    commitFile,
    releasePreviousFile,
    startTimeoutSeconds = START_TIMEOUT_SECONDS,
  } = params;
  if (signal?.aborted || !isMounted()) throw createAbortError();
  if (releasePreviousFile) {
    await Promise.resolve(releasePreviousFile()).catch(() => {});
  }
  if (signal?.aborted || !isMounted()) throw createAbortError();

  // INVARIANT: Serialize screenshot turns per phone so Refresh waits for any in-flight start and stop to finish.
  let inFlight = activePhoneCaptures.get(phoneId);
  while (inFlight) {
    await awaitWithAbort(inFlight, signal);
    if (signal?.aborted || !isMounted()) throw createAbortError();
    inFlight = activePhoneCaptures.get(phoneId);
  }

  let releaseSlot!: () => void;
  const slot = new Promise<void>((resolve) => {
    releaseSlot = resolve;
  });
  activePhoneCaptures.set(phoneId, slot);

  let interactId: string | undefined;
  let createdFilePath: string | null = null;
  try {
    interactId = await startDirectInteract(
      client,
      phoneId,
      [{ type: "screenshot" }],
      startTimeoutSeconds,
      "Timed out starting the phone screenshot. Try refreshing.",
    );
    if (signal?.aborted || !isMounted()) throw createAbortError();

    const deadline = Date.now() + INTERACT_CAPTURE_TIMEOUT_MS;
    let finalStatus: Lusor.InteractStatus | undefined;

    for (;;) {
      const status = await client.getInteractStatus({ id: interactId }, { abortSignal: signal });
      if (signal?.aborted || !isMounted()) throw createAbortError();
      if (status.status !== "processing") {
        finalStatus = status;
        break;
      }
      if (Date.now() + INTERACT_POLL_INTERVAL_MS > deadline) {
        throw new Error("Timed out waiting for the phone screenshot. Try refreshing.");
      }
      await sleep(INTERACT_POLL_INTERVAL_MS, signal);
    }

    if (finalStatus.status !== "completed") {
      const detail = finalStatus.error ? redactText(finalStatus.error) : undefined;
      throw new Error(detail || "Couldn't capture the phone screen. Check that the phone is unlocked and online.");
    }

    const extracted = extractScreenshotFromInteract(finalStatus);
    if (!extracted) {
      throw new Error("Lusor finished the screenshot turn without returning an image.");
    }

    const { bytes, ext } = await resolveImageBytes(extracted.source, signal);
    if (signal?.aborted || !isMounted()) throw createAbortError();

    await mkdir(supportPath, { recursive: true, mode: 0o700 });
    const filePath = path.join(supportPath, `screen-${randomUUID()}.${ext}`);
    await writeExclusiveScreenshotFile(filePath, bytes);
    createdFilePath = filePath;

    if (signal?.aborted || !isMounted()) {
      throw createAbortError();
    }

    commitFile(createdFilePath);
    createdFilePath = null;

    return {
      revision,
      filePath,
      width: extracted.width,
      height: extracted.height,
      capturedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (createdFilePath) {
      await unlink(createdFilePath).catch(() => {});
    }
    if (signal?.aborted || !isMounted() || isAbortError(err)) throw createAbortError();
    throw err;
  } finally {
    try {
      if (interactId) {
        // INVARIANT: Always release the interact turn even if the user closed the view or refreshed.
        await stopInteractBounded(client, interactId);
      }
    } finally {
      if (activePhoneCaptures.get(phoneId) === slot) {
        activePhoneCaptures.delete(phoneId);
      }
      releaseSlot();
    }
  }
}

export function PhoneScreen({
  client,
  phone,
  newTaskTarget,
}: {
  client: LusorClient;
  phone: Phone;
  newTaskTarget?: ReactElement;
}) {
  const [revision, setRevision] = useState(0);
  const abortable = useRef<AbortController | null>(null);
  const activeFileRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  function releaseActiveFile(): Promise<void> {
    const current = activeFileRef.current;
    activeFileRef.current = null;
    return removeFileQuietly(current);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void releaseActiveFile();
    };
  }, []);

  useEffect(() => {
    return () => {
      void releaseActiveFile();
    };
  }, [phone.id]);

  const { data, error, isLoading } = usePromise(
    async (activeClient: LusorClient, phoneId: string, fetchRevision: number): Promise<ScreenCapture> =>
      capturePhoneScreen({
        client: activeClient,
        phoneId,
        revision: fetchRevision,
        supportPath: environment.supportPath,
        signal: abortable.current?.signal,
        isMounted: () => mountedRef.current,
        releasePreviousFile: releaseActiveFile,
        commitFile: (filePath) => {
          const previous = activeFileRef.current;
          activeFileRef.current = filePath;
          if (previous && previous !== filePath) {
            void removeFileQuietly(previous);
          }
        },
      }),
    [client, phone.id, revision],
    {
      abortable,
      onError: () => {},
    },
  );

  const capture = data?.revision === revision ? data : undefined;
  const secret = workspaceKey();
  const errorMessage =
    !isLoading && !capture && error
      ? redactText(
          error instanceof LusorError
            ? requestError(error, "Check that the phone is online and try refreshing.")
            : error instanceof Error && error.message
              ? error.message
              : "Check that the phone is online and try refreshing.",
          secret,
        )
      : undefined;

  const imageUrl = capture
    ? pathToFileURL(capture.filePath).href.replace(/\(/g, "%28").replace(/\)/g, "%29")
    : undefined;
  const markdown = imageUrl
    ? `![Phone screen](${imageUrl}?raycast-height=420)`
    : errorMessage
      ? `## Couldn't capture phone screen\n\n${escapeMarkdownBlock(errorMessage, secret)}`
      : `Capturing screen from ${escapeMarkdownInline(redactText(phone.name, secret))}...`;

  const capturedLabel = formatRelativeTime(capture?.capturedAt);

  return (
    <Detail
      navigationTitle={`${phone.name} Screen`}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Phone" text={phone.name} />
          {phone.platform && <Detail.Metadata.Label title="Platform" text={phone.platform} />}
          <Detail.Metadata.Label title="Device ID" text={phone.id} />
          {capture?.width && capture?.height && (
            <Detail.Metadata.Label title="Resolution" text={`${capture.width} x ${capture.height}`} />
          )}
          {capturedLabel && <Detail.Metadata.Label title="Captured" text={capturedLabel} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh Screen"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              void releaseActiveFile();
              setRevision((current) => current + 1);
            }}
          />
          {newTaskTarget && <Action.Push title="New Task" icon={Icon.Pencil} target={newTaskTarget} />}
          <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
