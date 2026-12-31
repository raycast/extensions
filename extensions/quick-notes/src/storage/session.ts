// What one running command uses to change notes: the change is saved at once, and the
// Markdown folder is brought up to date behind it, one piece of work at a time.
import { affectsFolder, commit, exportCommitted } from "./changes";
import type { Workspace } from "./changes";
import { exportPending, FolderUnavailableError, syncFolder } from "./folder";
import type { FolderReport } from "./folder";
import type { Draft, TransactOptions } from "./store";

export interface Change<T> {
  /** The change is saved by the time this is handed back. */
  result: T;
  /**
   * Settles once the files the change touched are written or in the Trash. Never rejects: it
   * gives a sentence for the user when the folder could not follow (the change is saved either way).
   */
  folder: Promise<string | undefined>;
}

export interface Session {
  /** Applies a change to the stored notes and tags. Throws when it cannot be saved. */
  change<T>(fn: (draft: Draft) => T, options?: TransactOptions): Change<T>;
  /** Writes every note whose file is missing or behind. Resolves to undefined without a folder. */
  catchUp(): Promise<FolderReport | undefined>;
  /** Two-way sync with the folder. Resolves to undefined without a folder. */
  sync(): Promise<FolderReport | undefined>;
  /** Resolves when no folder work is left. A command that ends on its own waits for this first. */
  settle(): Promise<void>;
}

export interface SessionOptions {
  /** Where the data is and which folder it is saved to. Asked again for every piece of work. */
  workspace: () => Workspace;
  /** Called whenever the stored notes may have changed. */
  onChange?: () => void;
  /** How long after a change the rest of the folder is looked at, in milliseconds. */
  catchUpDelay?: number;
}

export const FOLDER_AWAY = "Auto Save folder not found. Its files are updated once the folder is back.";

const problemFrom = (error: unknown): string =>
  error instanceof FolderUnavailableError
    ? FOLDER_AWAY
    : `The Auto Save folder could not be updated (${error instanceof Error ? error.message : String(error)})`;

export const createSession = ({
  workspace,
  onChange = () => undefined,
  catchUpDelay = 250,
}: SessionOptions): Session => {
  let tail: Promise<unknown> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Folder work runs one piece after another, in the order it was asked for
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task);
    tail = run.catch(() => undefined);
    return run;
  };

  const catchUp = (): Promise<FolderReport | undefined> => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    return enqueue(async () => {
      const { folder } = workspace();
      return folder ? exportPending(folder) : undefined;
    });
  };

  // A save writes the files it is about and returns. Files that are missing for other
  // reasons (the folder was away, or was only just chosen) follow a moment later, and on
  // the next save or sync if this command is closed before then.
  const catchUpSoon = (): void => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = undefined;
      catchUp().catch(() => undefined);
    }, catchUpDelay);
  };

  const change = <T>(fn: (draft: Draft) => T, options: TransactOptions = {}): Change<T> => {
    const space = workspace();
    const committed = commit(space, fn, options);
    onChange();
    if (!space.folder || !affectsFolder(committed)) {
      return { result: committed.result, folder: Promise.resolve(undefined) };
    }
    const folder = enqueue(() => exportCommitted(space, committed)).then(
      (report) => report?.problems[0],
      (error: unknown) => problemFrom(error),
    );
    catchUpSoon();
    return { result: committed.result, folder };
  };

  const sync = (): Promise<FolderReport | undefined> =>
    enqueue(async () => {
      const { folder } = workspace();
      try {
        return folder ? await syncFolder(folder) : undefined;
      } finally {
        onChange();
      }
    });

  const settle = async (): Promise<void> => {
    if (timer) {
      await catchUp().catch(() => undefined);
    }
    // Work that was asked for while waiting is waited for as well
    let seen: Promise<unknown>;
    do {
      seen = tail;
      await seen;
    } while (seen !== tail);
  };

  return { change, catchUp, sync, settle };
};
