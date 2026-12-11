// Stand-in for "@raycast/api" while running tests outside Raycast. Only what the tested
// modules touch is here. Nothing is shown or opened: what a module asks for is recorded,
// and a test says beforehand how an alert is answered or what the AI replies.
import fs from "node:fs";

export const LaunchType = { UserInitiated: "userInitiated", Background: "background" } as const;

export const environment = {
  get supportPath(): string {
    return process.env.QUICK_NOTES_TEST_SUPPORT_PATH ?? "";
  },
  launchType: LaunchType.UserInitiated as string,
  canAccess: (): boolean => true,
};

export const getPreferenceValues = () => ({ fileLocation: process.env.QUICK_NOTES_TEST_FOLDER || undefined });

// Any name stands for itself, so every icon and color the code asks for exists
const named = (kind: string): Record<string, string> =>
  new Proxy({} as Record<string, string>, { get: (_, name) => `${kind}:${String(name)}` });
export const Icon = named("icon");
export const Color = named("color");

export const Toast = { Style: { Success: "success", Failure: "failure", Animated: "animated" } } as const;
export const Alert = { ActionStyle: { Default: "default", Destructive: "destructive", Cancel: "cancel" } } as const;
export const Action = { Style: { Regular: "regular", Destructive: "destructive" } } as const;

export interface ShownToast {
  style?: string;
  title: string;
  message?: string;
  primaryAction?: { title: string; onAction: () => void };
  hidden?: boolean;
  hide: () => void;
}
/** Every toast that was shown, as it looks now (a toast can be changed after it is shown). */
export const toasts: ShownToast[] = [];
export const showToast = async (options: Omit<ShownToast, "hide">): Promise<ShownToast> => {
  const toast: ShownToast = {
    ...options,
    hide: () => {
      toast.hidden = true;
    },
  };
  toasts.push(toast);
  return toast;
};

export interface ShownAlert {
  title: string;
  message?: string;
  primaryAction?: { title: string; style?: string };
  dismissAction?: { title: string; style?: string };
}
export const alerts: ShownAlert[] = [];
/** How the next alerts are answered, in order: true for the primary action. Unanswered alerts are dismissed. */
export const alertAnswers: boolean[] = [];
/** Runs once an alert is up and before it is answered: what goes on elsewhere while the user reads it. */
export const whileAsked: { run?: () => void } = {};
export const confirmAlert = async (options: ShownAlert): Promise<boolean> => {
  alerts.push(options);
  whileAsked.run?.();
  return alertAnswers.shift() ?? false;
};

export const trashed: string[] = [];
export const trash = async (paths: string | string[]) => {
  for (const filePath of Array.isArray(paths) ? paths : [paths]) {
    trashed.push(filePath);
    fs.rmSync(filePath, { force: true });
  }
};

/** Set to make `open` fail, as when no app opens the file, or `Clipboard.copy`. */
export const failures = { open: false, copy: false };

export const copied: string[] = [];
export const Clipboard = {
  copy: async (text: string) => {
    if (failures.copy) {
      throw new Error("The clipboard is not available");
    }
    copied.push(text);
  },
};

export const opened: string[] = [];
export const open = async (target: string) => {
  if (failures.open) {
    throw new Error("No application can open this file");
  }
  opened.push(target);
};

export const navigation = { poppedToRoot: 0, preferencesOpened: 0 };
export const popToRoot = async () => {
  navigation.poppedToRoot++;
};
export const openExtensionPreferences = async () => {
  navigation.preferencesOpened++;
};

export const subtitles: (string | null | undefined)[] = [];
export const updateCommandMetadata = async (metadata: { subtitle?: string | null }) => {
  subtitles.push(metadata.subtitle);
};

/** What the AI is asked, and what it answers: the chunks one by one, then the whole text. */
export const ai: { prompts: string[]; chunks: string[]; fails: boolean; onChunk?: (chunk: string) => void } = {
  prompts: [],
  chunks: [],
  fails: false,
};
export const AI = {
  ask: (prompt: string) => {
    ai.prompts.push(prompt);
    const listeners: ((chunk: string) => void)[] = [];
    const answer = (async () => {
      await new Promise((resolve) => setImmediate(resolve));
      if (ai.fails) {
        throw new Error("The AI is not available");
      }
      for (const chunk of ai.chunks) {
        listeners.forEach((listener) => listener(chunk));
        ai.onChunk?.(chunk);
        await new Promise((resolve) => setImmediate(resolve));
      }
      return ai.chunks.join("");
    })();
    return Object.assign(answer, {
      on: (_event: "data", listener: (chunk: string) => void) => {
        listeners.push(listener);
      },
    });
  },
};

/** Forgets everything that was recorded and every answer that was prepared. */
export const resetRaycast = (): void => {
  for (const list of [toasts, alerts, alertAnswers, trashed, copied, opened, subtitles, ai.prompts, ai.chunks]) {
    list.length = 0;
  }
  ai.fails = false;
  ai.onChunk = undefined;
  whileAsked.run = undefined;
  failures.open = false;
  failures.copy = false;
  navigation.poppedToRoot = 0;
  navigation.preferencesOpened = 0;
  environment.launchType = LaunchType.UserInitiated;
};
