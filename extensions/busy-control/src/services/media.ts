import { randomBytes } from "node:crypto";
import type { BusyApi } from "../api/busy-api";
import { BusyError } from "../api/errors";
import type { AssetSource, DisplayElement, Font } from "../types/display";
import { prepareAnimation, prepareImage, prepareSound, type DeviceFile } from "../utils/convert";

/** Owner names on the device. Sounds have their own, so a new sound does not remove an image that is shown. */
export const APPLICATION = "raycast_busy_control";
const SOUND_APPLICATION = `${APPLICATION}_sound`;
// The first release used only a base-36 timestamp. The suffix keeps simultaneous uploads distinct.
const UPLOAD_NAME = /^[a-z0-9]{8}(?:-[a-f0-9]{12})?\.(?:png|image|anim|snd)$/;

const PRIORITY = 60;
const CENTER = { x: 36, y: 8, align: "center" } as const;
const SCROLL = { width: 72, scroll_rate: 1800, scroll_start_delay: 1000, scroll_repeat_delay: 1000 };
/** Upper estimate of the pixels for each character, to decide if text must scroll. */
const CHARACTER_WIDTH: Record<Font, number> = {
  tiny: 5,
  small: 5,
  normal: 6,
  condensed: 6,
  bold: 7,
  large: 7,
  extra_large: 8,
};
const MAX_TEXT_LENGTH = 200;
const MAX_DURATION_SECONDS = 24 * 60 * 60;

export type MediaSource = { stock: string } | { file: string };
type SendResult = void | { warning: string };

export interface TextOptions {
  text: string;
  font: Font;
  /** #RRGGBB */
  color: string;
  duration: number;
}

export function parseText(input: string): string {
  const text = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) throw new BusyError("invalid-input", "Enter some text.");
  if (text.length > MAX_TEXT_LENGTH) {
    throw new BusyError("invalid-input", `Use ${MAX_TEXT_LENGTH} characters or fewer.`);
  }
  if (!/^[\x20-\x7E]+$/.test(text)) {
    throw new BusyError(
      "invalid-input",
      "The BUSY Bar fonts have only basic Latin characters. Remove emoji and accents.",
    );
  }
  return text;
}

/** Seconds on the display. 0 keeps the content until it is cleared. */
export function parseSeconds(input: string): number {
  const text = input.trim();
  const seconds = Number(text);
  if (!/^\d{1,5}$/.test(text) || seconds > MAX_DURATION_SECONDS) {
    throw new BusyError("invalid-input", `Enter a whole number of seconds from 0 to ${MAX_DURATION_SECONDS}.`);
  }
  return seconds;
}

export async function sendText(api: BusyApi, options: TextOptions): Promise<void> {
  const text = parseText(options.text);
  const fits = text.length * CHARACTER_WIDTH[options.font] <= 72;
  await draw(api, {
    id: "content",
    type: "text",
    text,
    font: options.font,
    color: `${options.color}FF`,
    timeout: options.duration,
    ...CENTER,
    ...(fits ? {} : SCROLL),
  });
}

export function sendImage(api: BusyApi, source: MediaSource, duration: number): Promise<SendResult> {
  return sendMedia(api, APPLICATION, source, prepareImage, (asset) =>
    draw(api, { id: "content", type: "image", timeout: duration, ...CENTER, ...asset }),
  );
}

export function sendAnimation(api: BusyApi, source: MediaSource, duration: number): Promise<SendResult> {
  return sendMedia(api, APPLICATION, source, prepareAnimation, (asset) =>
    draw(api, { id: "content", type: "animation", loop: true, timeout: duration, ...CENTER, ...asset }),
  );
}

export function playSound(api: BusyApi, source: MediaSource): Promise<SendResult> {
  return sendMedia(api, SOUND_APPLICATION, source, prepareSound, async (asset) => {
    if ("path" in asset) await stopSound(api);
    await api.playSound(SOUND_APPLICATION, asset);
  });
}

/**
 * Removes only what this extension put on the display. Returns false when there
 * was nothing to remove. The API answers 400 in that case.
 */
export async function clearDisplay(api: BusyApi): Promise<boolean> {
  return ignoring([400], api.clearDrawing(APPLICATION));
}

/** Returns false when no sound was playing. The API answers 410 in that case. */
export async function stopSound(api: BusyApi): Promise<boolean> {
  return ignoring([410], api.stopSound());
}

async function draw(api: BusyApi, element: DisplayElement): Promise<void> {
  // The firmware rejects an element ID that is used again with another type, so start empty.
  await prepareDisplay(api);
  try {
    await api.draw({ application_name: APPLICATION, priority: PRIORITY, elements: [element] });
  } catch (error) {
    if (error instanceof BusyError && error.kind === "conflict") {
      throw new BusyError("conflict", "Stop the active BUSY session or the app that uses the display.", error.status);
    }
    throw error;
  }
}

/** Clears the previous content. A 409 is not a problem here: something else holds the display, so nothing is shown. */
export async function prepareDisplay(api: BusyApi): Promise<void> {
  await ignoring([400, 409], api.clearDrawing(APPLICATION));
}

async function sendMedia(
  api: BusyApi,
  application: string,
  source: MediaSource,
  prepare: (path: string) => Promise<DeviceFile>,
  present: (asset: AssetSource) => Promise<void>,
): Promise<SendResult> {
  if ("stock" in source) return present({ stock_path: source.stock });
  const { extension, data } = await prepare(source.file);
  const directory = `/ext/user_assets/${application}`;
  const previous = await previousUpload(api, directory, application === SOUND_APPLICATION);
  const path = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}${extension}`;

  const { result } = await api.uploadAsset(application, path, data);
  if (result !== "OK") throw new BusyError("invalid-response", "The BUSY Bar did not confirm the upload.");
  try {
    await present({ path });
  } catch (error) {
    // Draw and play reject requests with these codes. After a timeout the Bar may already be using the file.
    if (error instanceof BusyError && error.status && [400, 404, 409].includes(error.status)) {
      const removed = await removeUpload(api, `${directory}/${path}`);
      if (!removed) error.message += " The new file may still be on the Bar.";
    }
    throw error;
  }
  if (previous && previous !== path && !(await removeUpload(api, `${directory}/${previous}`))) {
    return { warning: "The previous file may still be on the Bar." };
  }
}

async function removeUpload(api: BusyApi, path: string): Promise<boolean> {
  try {
    const { result } = await api.removeStorageFile(path);
    return result === "OK";
  } catch (error) {
    if (error instanceof BusyError) return false;
    throw error;
  }
}

async function previousUpload(api: BusyApi, directory: string, sound: boolean): Promise<string | undefined> {
  try {
    const { list } = await api.listStorage(directory);
    // Only the latest upload in this owner's directory is a candidate for replacement.
    return list
      .filter(({ type, name }) => type === "file" && UPLOAD_NAME.test(name) && name.endsWith(".snd") === sound)
      .map(({ name }) => name)
      .sort()
      .at(-1);
  } catch (error) {
    // The Bar creates this directory on the first upload. Until then, listing it returns 400.
    if (error instanceof BusyError && error.status === 400) return undefined;
    throw error;
  }
}

/** Returns false when the request failed with one of the given HTTP statuses. */
async function ignoring(statuses: number[], request: Promise<unknown>): Promise<boolean> {
  try {
    await request;
    return true;
  } catch (error) {
    if (error instanceof BusyError && error.status && statuses.includes(error.status)) return false;
    throw error;
  }
}
