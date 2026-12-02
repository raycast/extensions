import { Action, ActionPanel, Clipboard, Form, Icon, Toast, showHUD, showToast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_LOCK_DELAY, delayChoices, delayLabel } from "./lock-delay";
import { SessionLock, changeLockDelay, createLock, lockDelayCommand } from "./pass-cli";
import { PassCliError } from "./types";

interface LockViewProps {
  /** The session's lock from now on, or nothing when pass-cli must be asked: an attempt failed. */
  onChanged: (lock?: SessionLock) => void;
  /** pass-cli ended the session, e.g. after too many wrong codes. */
  onLoggedOut: () => void;
}

const locksAfter = (seconds: number) => `Locks after ${delayLabel(seconds)} unused`;

/** Runs one attempt at a time, says how it went, and closes the screen once the lock is as asked. */
function useLockAttempts({ onChanged, onLoggedOut }: LockViewProps) {
  const { pop } = useNavigation();
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);
  // An attempt can end after the screen was closed, e.g. with Esc: it then closes no other.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  const close = () => {
    if (isOpen.current) pop();
  };

  /** `task` returns what the toast says once done, or nothing when it already changed the toast itself. */
  async function attempt(
    titles: { running: string; failed: string },
    task: (toast: Toast) => Promise<{ title: string; seconds: number } | undefined>,
  ): Promise<void> {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsBusy(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: titles.running });
      try {
        const done = await task(toast);
        if (!done) return;
        toast.style = Toast.Style.Success;
        toast.title = done.title;
        toast.message = locksAfter(done.seconds);
        onChanged({ hasLock: true, lockAfterSeconds: done.seconds });
        close();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        if (error instanceof PassCliError && error.type === "not_authenticated") {
          toast.title = "Logged Out";
          toast.message = "pass-cli ended the session. Log in again.";
          onLoggedOut();
          close();
          return;
        }
        toast.title = titles.failed;
        toast.message = error instanceof Error ? error.message : String(error);
        onChanged();
      }
    } finally {
      isRunning.current = false;
      setIsBusy(false);
    }
  }

  const create = (code: string, seconds: number) =>
    attempt({ running: "Creating Lock", failed: "Couldn't Create Lock" }, async () => {
      await createLock(code, seconds);
      return { title: "Lock Created", seconds };
    });

  return { isBusy, attempt, create };
}

function delayItems(current?: number) {
  return delayChoices(current).map((seconds) => (
    <Form.Dropdown.Item key={seconds} value={String(seconds)} title={delayLabel(seconds)} />
  ));
}

/** Where the extension can't type the code at pass-cli's prompt: the commands to run in a terminal instead. */
function LockCommandView({ lockAfterSeconds }: { lockAfterSeconds?: number }) {
  const hasLock = lockAfterSeconds !== undefined;
  const name = hasLock ? "Commands" : "Command";
  const { handleSubmit, itemProps } = useForm<{ delay: string }>({
    initialValues: { delay: String(lockAfterSeconds ?? DEFAULT_LOCK_DELAY) },
    onSubmit: async ({ delay }) => {
      await Clipboard.copy(await lockDelayCommand(Number(delay), hasLock));
      await showHUD(`${name} Copied`);
    },
  });
  return (
    <Form
      navigationTitle={hasLock ? "Change Lock Delay" : "Create Lock"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Copy ${name}`} icon={Icon.Clipboard} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.delay} title="Lock After">
        {delayItems(lockAfterSeconds)}
      </Form.Dropdown>
      <Form.Description
        text={`Copy the ${name.toLowerCase()}, run ${hasLock ? "them" : "it"} in PowerShell and enter your lock code when asked.`}
      />
    </Form>
  );
}

/**
 * Changes how long the session may stay unused before it locks. pass-cli can only remove the lock and create it again:
 * when the second step fails, the screen offers it again, with the code the first one checked.
 */
function ChangeLockDelayForm({ lockAfterSeconds, ...callbacks }: LockViewProps & { lockAfterSeconds: number }) {
  const { isBusy, attempt, create } = useLockAttempts(callbacks);
  const [isRemoved, setIsRemoved] = useState(false);
  // The removed lock's code, and the delay asked for: kept for Create Lock Again only, while this screen is open.
  const removedLock = useRef<{ code: string; seconds: number } | undefined>(undefined);
  useEffect(
    () => () => {
      removedLock.current = undefined;
    },
    [],
  );
  const { handleSubmit, itemProps, setValue } = useForm<{ delay: string; code: string }>({
    initialValues: { delay: String(lockAfterSeconds), code: "" },
    validation: { code: (value) => (value ? undefined : "Enter your lock code") },
    onSubmit: ({ delay, code }) => change(code, Number(delay)),
  });

  const change = (code: string, seconds: number) =>
    attempt({ running: "Changing Lock Delay", failed: "Couldn't Change Lock Delay" }, async (toast) => {
      // Whatever happens, the code doesn't stay on screen.
      setValue("code", "");
      const result = await changeLockDelay(code, seconds);
      if (result.state === "changed") return { title: "Lock Delay Changed", seconds };
      toast.style = Toast.Style.Failure;
      toast.title = "Lock Removed";
      toast.message = result.reason.message;
      removedLock.current = { code, seconds };
      setIsRemoved(true);
      callbacks.onChanged({ hasLock: false });
      return undefined;
    });

  const createAgain = async () => {
    if (removedLock.current) await create(removedLock.current.code, removedLock.current.seconds);
  };

  if (isRemoved) {
    return (
      <Form
        navigationTitle="Change Lock Delay"
        isLoading={isBusy}
        actions={
          <ActionPanel>
            <Action title="Create Lock Again" icon={Icon.Lock} onAction={createAgain} />
          </ActionPanel>
        }
      >
        <Form.Description text="Your session has no lock now. Choose Create Lock Again to restore it with the same code." />
      </Form>
    );
  }

  return (
    <Form
      navigationTitle="Change Lock Delay"
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Change Lock Delay" icon={Icon.Clock} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.delay} title="Lock After">
        {delayItems(lockAfterSeconds)}
      </Form.Dropdown>
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Enter your lock code" />
      <Form.Description text="Your lock code stays the same." />
    </Form>
  );
}

/** Creates a lock for a session without one. */
function CreateLockForm(callbacks: LockViewProps) {
  const { isBusy, create } = useLockAttempts(callbacks);
  const { handleSubmit, itemProps, setValue, values } = useForm<{ delay: string; code: string; confirmation: string }>({
    initialValues: { delay: String(DEFAULT_LOCK_DELAY), code: "", confirmation: "" },
    validation: {
      // pass-cli leaves out the spaces around a code.
      code: (value) => (value?.trim() ? undefined : "Choose a lock code"),
      confirmation: (value): string | undefined => (value === values.code ? undefined : "The codes don't match"),
    },
    onSubmit: async ({ delay, code }) => {
      // Whatever happens, the code doesn't stay on screen.
      setValue("code", "");
      setValue("confirmation", "");
      await create(code, Number(delay));
    },
  });

  return (
    <Form
      navigationTitle="Create Lock"
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Lock" icon={Icon.Lock} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.delay} title="Lock After">
        {delayItems()}
      </Form.Dropdown>
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Choose a lock code" />
      <Form.PasswordField {...itemProps.confirmation} title="Confirm Lock Code" placeholder="Enter it again" />
      <Form.Description text="If you forget this code, the only way out is Logout, then a new login." />
    </Form>
  );
}

const canTypeCode = process.platform === "darwin";

export function ChangeLockDelayView({ lockAfterSeconds, ...callbacks }: LockViewProps & { lockAfterSeconds?: number }) {
  const current = lockAfterSeconds ?? DEFAULT_LOCK_DELAY;
  if (!canTypeCode) return <LockCommandView lockAfterSeconds={current} />;
  return <ChangeLockDelayForm lockAfterSeconds={current} {...callbacks} />;
}

export function CreateLockView(callbacks: LockViewProps) {
  if (!canTypeCode) return <LockCommandView />;
  return <CreateLockForm {...callbacks} />;
}
