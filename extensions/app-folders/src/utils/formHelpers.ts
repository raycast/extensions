import { Clipboard, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import fsSync from "fs";
import os from "os";
import path from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import { Folder } from "../types";
import { t } from "./i18n";
import { isCustomIconFile } from "./iconExtractor";
import {
  decodeClipboardFilePath,
  IS_WINDOWS,
  isLocalAbsolutePath,
  stripAppExtension,
} from "./platform";

export function useSubmitLock(): {
  isSubmitting: boolean;
  runLocked: (fn: () => Promise<void>) => Promise<void>;
} {
  const lockRef = useRef(false);
  const isMountedRef = useRef(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const runLocked = useCallback(async (fn: () => Promise<void>) => {
    if (lockRef.current) return;
    lockRef.current = true;
    if (isMountedRef.current) {
      setIsSubmitting(true);
    }
    try {
      await fn();
    } finally {
      lockRef.current = false;
      if (isMountedRef.current) {
        setIsSubmitting(false);
      }
    }
  }, []);

  return { isSubmitting, runLocked };
}

export function validateRequiredText(value?: string): string | undefined {
  if (!value || !value.trim()) {
    return t.requiredFieldError;
  }
  return undefined;
}

export function validateOptionalIconFiles(
  files?: string[],
): string | undefined {
  if (!files || files.length === 0) return undefined;
  const trimmed = files[0]?.trim();
  if (!trimmed) return undefined;
  if (!isCustomIconFile(trimmed)) {
    return t.invalidIconFileError;
  }
  if (isLocalAbsolutePath(trimmed) && !fsSync.existsSync(trimmed)) {
    return t.invalidIconFileError;
  }
  return undefined;
}

export function parseKeywordList(raw: string): string[] {
  const unique = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed) {
      unique.add(trimmed);
      if (unique.size >= 30) break;
    }
  }
  return Array.from(unique);
}

export function useExclusiveAction(): (
  fn: () => Promise<void>,
) => Promise<void> {
  const inFlightRef = useRef(false);
  return useCallback(async (fn: () => Promise<void>) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      await fn();
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    } finally {
      inFlightRef.current = false;
    }
  }, []);
}

async function readClipboardIconPath(): Promise<string | null> {
  const clip = await Clipboard.read();
  const rawCandidate = clip.file || clip.text?.trim() || "";
  const decodedPath = decodeClipboardFilePath(rawCandidate);
  if (
    decodedPath &&
    fsSync.existsSync(decodedPath) &&
    isCustomIconFile(decodedPath)
  ) {
    return decodedPath;
  }
  return null;
}

export async function pasteClipboardIcon(
  onLoaded: (filePath: string) => void,
): Promise<void> {
  try {
    const decodedPath = await readClipboardIconPath();
    if (decodedPath) {
      onLoaded(decodedPath);
      await showToast({
        style: Toast.Style.Success,
        title: "Icon Loaded from Clipboard",
        message: path.basename(decodedPath),
      });
    } else {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Valid Image Found in Clipboard",
        message: t.noValidClipboardImageMessage,
      });
    }
  } catch (err) {
    await showFailureToast(err, { title: t.errorTitle });
  }
}

export function buildSlotOptions(
  allFolders: Folder[],
  currentFolderId?: string,
  maxSlots = 5,
): Array<{ value: string; label: string }> {
  return [
    { value: "none", label: t.noSlot },
    ...Array.from({ length: maxSlots }, (_, idx) => {
      const slotNum = idx + 1;
      const occupyingFolder = allFolders.find((f) => f.slot === slotNum);
      let label = t.slotAvailable(slotNum);
      if (occupyingFolder) {
        label =
          currentFolderId && occupyingFolder.id === currentFolderId
            ? t.slotCurrent(slotNum)
            : t.slotOccupied(slotNum, occupyingFolder.name);
      }
      return {
        value: String(slotNum),
        label,
      };
    }),
  ];
}

const WINDOWS_RESERVED_BASENAME_REGEX =
  /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function sanitizeBackupFileName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[<>:"/\\|?*]/.test(trimmed)) return null;
  const base = path.basename(trimmed);
  if (!base || base === "." || base === "..") return null;
  for (let i = 0; i < base.length; i++) {
    if (base.charCodeAt(i) < 32) return null;
  }
  const withExt = base.toLowerCase().endsWith(".json") ? base : `${base}.json`;
  const stem = withExt.slice(0, -5).trim();
  if (!stem || stem === "." || stem === ".." || /\.$/.test(stem)) return null;
  if (WINDOWS_RESERVED_BASENAME_REGEX.test(stem)) return null;
  return withExt;
}

export function formatDisplayAppName(appPathOrName: string): string {
  const trimmed = appPathOrName.trim();
  if (!trimmed) return "";
  const tail = trimmed.split(/[\\/]/).pop() || trimmed;
  return stripAppExtension(tail);
}

export function formatShortParentPath(targetPath: string): string {
  const parent = IS_WINDOWS
    ? path.win32.dirname(targetPath)
    : path.dirname(targetPath);
  if (!IS_WINDOWS) {
    const home = os.homedir();
    if (parent === home) return "~";
    if (parent.startsWith(`${home}/`)) {
      return `~${parent.slice(home.length)}`;
    }
  }
  return parent;
}
