import { LusorError, type Lusor, type LusorClient } from "@lusor/sdk";
import { environment } from "@raycast/api";
import { unlink } from "node:fs/promises";
import {
  INTERACT_CAPTURE_TIMEOUT_MS,
  INTERACT_POLL_INTERVAL_MS,
  sleep,
  START_TIMEOUT_SECONDS,
  startDirectInteract,
  stopInteractBounded,
} from "../interact";
import { createClient, isHttpsUrl, isTaskId, redactText, requestError, workspaceKey } from "../lusor";
import {
  DATA_IMAGE_PATTERN,
  extractHttpsScreenshotFromEvents,
  extractScreenshotFromInteract,
  formatScreenshotMarkdownUrl,
  persistChatScreenshot,
} from "../screenshot";
import { latestReplayFrameUrl } from "../task-format";

const MAX_ELEMENTS = 80;
const MAX_SUMMARY_CHARS = 1500;
const SESSION_LOOKUP_TIMEOUT_SECONDS = 5;

export type ViewScreenInput = {
  /** The phone ID returned by list-phones. */
  phoneId: string;
};

export type ScreenElementSummary = {
  ref?: string;
  text?: string;
  desc?: string;
  value?: string;
  id?: string;
  class?: string;
};

export type ViewScreenResult = {
  phoneId: string;
  seq?: number;
  screenWidth?: number;
  screenHeight?: number;
  screenshotUrl?: string;
  screenshotWidth?: number;
  screenshotHeight?: number;
  screenshotMarkdown?: string;
  sessionUrl: string;
  elementCount: number;
  truncated: boolean;
  summary: string;
  elements: ScreenElementSummary[];
};

type ResolvedScreenshot = {
  url: string;
  width?: number;
  height?: number;
};

type ViewScreenClient = Pick<LusorClient, "startInteract" | "getInteractStatus" | "stopInteraction"> &
  Partial<Pick<LusorClient, "session">>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, secret: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const collapsed = redactText(value, secret).replace(/\s+/g, " ").trim();
  return collapsed.length > 0 ? collapsed : undefined;
}

function positiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

function containsSecret(value: string, secret: string): boolean {
  return Boolean(secret && value.includes(secret));
}

function extractDirectStateRecord(output: string | null): Record<string, unknown> | undefined {
  if (typeof output !== "string" || !output.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(output);
    if (Array.isArray(parsed)) {
      for (let i = parsed.length - 1; i >= 0; i -= 1) {
        const item = parsed[i];
        if (isRecord(item) && (item.type === "state" || Array.isArray(item.elements))) {
          return item;
        }
      }
      const last = parsed[parsed.length - 1];
      return isRecord(last) && last.type !== "screenshot" ? last : undefined;
    }
    return isRecord(parsed) && parsed.type !== "screenshot" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function findSessionHttpsScreenshot(
  client: ViewScreenClient,
  interactId: string,
  secret: string,
): Promise<string | undefined> {
  if (!client.session) return undefined;
  const session = client.session(interactId);
  try {
    const replay = await session.replay({}, { timeoutInSeconds: SESSION_LOOKUP_TIMEOUT_SECONDS });
    const replayUrl = latestReplayFrameUrl(replay);
    if (replayUrl && !containsSecret(replayUrl, secret)) return replayUrl;
  } catch {
    void 0;
  }

  try {
    const events = await session.events({}, { timeoutInSeconds: SESSION_LOOKUP_TIMEOUT_SECONDS });
    if (Array.isArray(events.data)) {
      const eventUrl = extractHttpsScreenshotFromEvents(events.data);
      if (eventUrl && !containsSecret(eventUrl, secret)) return eventUrl;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function resolveScreenshotForChat(params: {
  client: ViewScreenClient;
  interactId: string;
  status: Lusor.InteractStatus;
  secret: string;
  supportPath?: string;
}): Promise<ResolvedScreenshot | undefined> {
  const { client, interactId, status, secret, supportPath } = params;
  const extracted = extractScreenshotFromInteract(status);

  if (extracted && isHttpsUrl(extracted.source) && !containsSecret(extracted.source, secret)) {
    return {
      url: extracted.source,
      width: extracted.width,
      height: extracted.height,
    };
  }

  const sessionUrl = await findSessionHttpsScreenshot(client, interactId, secret);
  if (sessionUrl) {
    return {
      url: sessionUrl,
      width: extracted?.width,
      height: extracted?.height,
    };
  }

  if (extracted && DATA_IMAGE_PATTERN.test(extracted.source)) {
    try {
      const persisted = await persistChatScreenshot({
        supportPath: supportPath ?? environment.supportPath,
        source: extracted.source,
      });
      if (containsSecret(persisted.fileUrl, secret)) {
        await unlink(persisted.filePath).catch(() => {});
        return undefined;
      }
      return {
        url: persisted.fileUrl,
        width: extracted.width,
        height: extracted.height,
      };
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export function extractScreenStateFromInteract(
  phoneId: string,
  status: Lusor.InteractStatus,
  interactId: string,
  options?: {
    secret?: string;
    screenshot?: ResolvedScreenshot;
  },
): ViewScreenResult {
  const secret = options?.secret ?? workspaceKey();
  const screenshot = options?.screenshot;
  const record = extractDirectStateRecord(status.output);
  if (record && record.ok === false && !screenshot) {
    const detail = cleanString(record.error, secret);
    throw new Error(detail || "Couldn't read the phone screen.");
  }

  const rawElements = Array.isArray(record?.elements) ? record.elements.filter(isRecord) : [];
  const totalCount =
    typeof record?.elementCount === "number" && Number.isFinite(record.elementCount)
      ? Math.max(0, Math.round(record.elementCount))
      : rawElements.length;
  const truncated = rawElements.length > MAX_ELEMENTS;
  const elements: ScreenElementSummary[] = rawElements.slice(0, MAX_ELEMENTS).map((item) => {
    const entry: ScreenElementSummary = {};
    const ref = cleanString(item.ref, secret);
    const text = cleanString(item.text, secret);
    const desc = cleanString(item.desc, secret);
    const value = cleanString(item.value, secret);
    const id = cleanString(item.id, secret);
    const cls = cleanString(item.class, secret);
    if (ref) entry.ref = ref;
    if (text) entry.text = text;
    if (desc) entry.desc = desc;
    if (value) entry.value = value;
    if (id) entry.id = id;
    if (cls) entry.class = cls;
    return entry;
  });

  const snippets: string[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const label = el.text ?? el.desc ?? el.value;
    if (!label || seen.has(label)) continue;
    seen.add(label);
    snippets.push(label);
  }

  const markdownFallback = cleanString(status.data?.markdown, secret);
  const seq = typeof record?.seq === "number" && Number.isFinite(record.seq) ? record.seq : undefined;
  const screenWidth = positiveInt(record?.screenWidth);
  const screenHeight = positiveInt(record?.screenHeight);
  const dimensions = screenWidth && screenHeight ? `${screenWidth}x${screenHeight}` : undefined;

  let bodySummary: string;
  if (snippets.length > 0) {
    const joined = snippets.join(" | ");
    bodySummary = joined.length > MAX_SUMMARY_CHARS ? `${joined.slice(0, MAX_SUMMARY_CHARS - 3).trimEnd()}...` : joined;
  } else if (markdownFallback) {
    bodySummary =
      markdownFallback.length > MAX_SUMMARY_CHARS
        ? `${markdownFallback.slice(0, MAX_SUMMARY_CHARS - 3).trimEnd()}...`
        : markdownFallback;
  } else {
    bodySummary = "Screen captured with no readable text elements.";
  }

  const headerParts = [`${totalCount} ${totalCount === 1 ? "element" : "elements"}`];
  if (dimensions) headerParts.push(dimensions);
  const summary = `Screen (${headerParts.join(", ")}): ${bodySummary}`;
  const sessionUrl = `https://app.lusor.ai/session/${encodeURIComponent(interactId)}`;

  const safeScreenshotUrl = screenshot && !containsSecret(screenshot.url, secret) ? screenshot.url : undefined;
  const screenshotMarkdown = safeScreenshotUrl
    ? `![Phone screen](${formatScreenshotMarkdownUrl(safeScreenshotUrl)})`
    : undefined;

  return {
    phoneId,
    ...(seq !== undefined ? { seq } : {}),
    ...(screenWidth !== undefined ? { screenWidth } : {}),
    ...(screenHeight !== undefined ? { screenHeight } : {}),
    ...(safeScreenshotUrl ? { screenshotUrl: safeScreenshotUrl } : {}),
    ...(safeScreenshotUrl && screenshot?.width !== undefined ? { screenshotWidth: screenshot.width } : {}),
    ...(safeScreenshotUrl && screenshot?.height !== undefined ? { screenshotHeight: screenshot.height } : {}),
    ...(screenshotMarkdown ? { screenshotMarkdown } : {}),
    sessionUrl,
    elementCount: totalCount,
    truncated,
    summary,
    elements,
  };
}

export async function viewScreenWithClient(
  client: ViewScreenClient,
  input: ViewScreenInput,
  options?: {
    secret?: string;
    supportPath?: string;
    startTimeoutSeconds?: number;
    captureTimeoutMs?: number;
  },
): Promise<ViewScreenResult> {
  const secret = options?.secret ?? workspaceKey();
  const phoneId = input.phoneId.trim();
  if (!isTaskId(phoneId)) {
    throw new Error("Provide a valid phoneId from list-phones.");
  }

  let interactId: string | undefined;
  try {
    interactId = await startDirectInteract(
      client,
      phoneId,
      [{ type: "state" }, { type: "screenshot" }],
      options?.startTimeoutSeconds ?? START_TIMEOUT_SECONDS,
      "Timed out starting the phone screen read. Try again.",
    );

    const deadline = Date.now() + (options?.captureTimeoutMs ?? INTERACT_CAPTURE_TIMEOUT_MS);
    let finalStatus: Lusor.InteractStatus | undefined;

    for (;;) {
      const status = await client.getInteractStatus({ id: interactId });
      if (status.status !== "processing") {
        finalStatus = status;
        break;
      }
      if (Date.now() + INTERACT_POLL_INTERVAL_MS > deadline) {
        throw new Error("Timed out waiting for the phone screen read. Try again.");
      }
      await sleep(INTERACT_POLL_INTERVAL_MS, undefined);
    }

    if (finalStatus.status !== "completed") {
      const detail = finalStatus.error ? redactText(finalStatus.error, secret) : undefined;
      throw new Error(detail || "Couldn't read the phone screen. Check that the phone is unlocked and online.");
    }

    const screenshot = await resolveScreenshotForChat({
      client,
      interactId,
      status: finalStatus,
      secret,
      supportPath: options?.supportPath,
    });

    return extractScreenStateFromInteract(phoneId, finalStatus, interactId, {
      secret,
      screenshot,
    });
  } catch (error) {
    if (error instanceof LusorError) {
      throw new Error(redactText(requestError(error, "Couldn't read the phone screen."), secret));
    }
    if (error instanceof Error) {
      throw new Error(redactText(error.message, secret));
    }
    throw new Error("Couldn't read the phone screen.");
  } finally {
    if (interactId) {
      // INVARIANT: Always release the interact turn even if polling timed out or failed.
      await stopInteractBounded(client, interactId);
    }
  }
}

/**
 * Capture a screenshot and read the current screen elements of a connected Lusor phone without acting on it.
 */
export default async function viewScreen(input: ViewScreenInput): Promise<ViewScreenResult> {
  const client = createClient();
  if (!client) {
    throw new Error("Add your Lusor Workspace API Key in Raycast extension preferences.");
  }
  return viewScreenWithClient(client, input);
}
