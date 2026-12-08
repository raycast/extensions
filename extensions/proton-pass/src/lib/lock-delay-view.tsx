import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  Toast,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_LOCK_DELAY, MAX_LOCK_DELAY, delayChoices, delayLabel } from "./lock-delay";
import {
  SessionLock,
  changeLockCode,
  changeLockDelay,
  createLock,
  getSessionLock,
  lockCodeCommand,
  lockDelayCommand,
  removeLock,
  removeLockCommand,
} from "./pass-cli";
import { PassCliError } from "./types";

interface LockViewProps {
  /** The session's lock from now on, or nothing when pass-cli must be asked, after an attempt failed. */
  onChanged: (lock?: SessionLock) => void | Promise<void>;
  /** pass-cli ended the session, e.g. after too many wrong codes. */
  onLoggedOut: () => void;
}

/** Login's Logout, the way out of a forgotten code: `whenDone` runs once logged out. */
type LogOut = (whenDone: () => void) => void | Promise<void>;

/** For the screens that ask for the lock's current code. */
interface CodeViewProps extends LockViewProps {
  logOut: LogOut;
}

const MAX_DELAY = `pass-cli allows ${delayLabel(MAX_LOCK_DELAY)} at most.`;
const FORGOT_CODE = "Forgot your code? Choose Logout in the Actions, then log in again.";
const NO_LOCK = "Your session will no longer lock itself.";
const RUN_COMMANDS = "Copy the commands, run them in PowerShell and enter your lock code when asked";

const locksAfter = (seconds: number) => `Locks after ${delayLabel(seconds)} unused`;
const LOGGED_OUT = { title: "Logged Out", message: "pass-cli ended the session. Log in again." };

/** Closes the screen, unless it was closed meanwhile, e.g. with Esc: nothing then closes another. */
function useClose() {
  const { pop } = useNavigation();
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return () => {
    if (isOpen.current) pop();
  };
}

/** Runs one attempt at a time, says how it went, and closes the screen once the lock is as asked. */
function useLockAttempts({ onChanged, onLoggedOut }: LockViewProps) {
  const close = useClose();
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);

  /** `task` returns what the toast says once done and the lock as it is then, or nothing when it said so itself. */
  async function attempt(
    titles: { running: string; failed: string },
    task: (toast: Toast) => Promise<{ title: string; lock: SessionLock } | undefined>,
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
        if (done.lock.lockAfterSeconds !== undefined) toast.message = locksAfter(done.lock.lockAfterSeconds);
        onChanged(done.lock);
        close();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        if (error instanceof PassCliError && error.type === "not_authenticated") {
          toast.title = LOGGED_OUT.title;
          toast.message = LOGGED_OUT.message;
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
      return { title: "Lock Created", lock: { hasLock: true, lockAfterSeconds: seconds } };
    });

  return { isBusy, attempt, create, close };
}

/**
 * pass-cli can only remove a lock and create it again to change it: when the second step fails, the screen offers it
 * again. The code and the delay to create it with are kept for that only, while the screen is open.
 */
function useRemovedLock(create: (code: string, seconds: number) => Promise<void>) {
  const [isRemoved, setIsRemoved] = useState(false);
  const removed = useRef<{ code: string; seconds: number } | undefined>(undefined);
  useEffect(
    () => () => {
      removed.current = undefined;
    },
    [],
  );
  return {
    isRemoved,
    /** Says on `toast` why the lock is gone, and keeps what Create Lock Again needs. */
    keep(toast: Toast, reason: PassCliError, code: string, seconds: number) {
      toast.style = Toast.Style.Failure;
      toast.title = "Lock Removed";
      toast.message = reason.message;
      removed.current = { code, seconds };
      setIsRemoved(true);
    },
    createAgain: async () => {
      if (removed.current) await create(removed.current.code, removed.current.seconds);
    },
  };
}

/** `code` names the code the lock is created again with. */
function lockRemovedForm(title: string, code: string, isBusy: boolean, createAgain: () => Promise<void>) {
  return (
    <Form
      navigationTitle={title}
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action title="Create Lock Again" icon={Icon.Lock} onAction={createAgain} />
        </ActionPanel>
      }
    >
      <Form.Description text={`Your session has no lock now. Choose Create Lock Again to restore it with ${code}.`} />
    </Form>
  );
}

function logOutAction(logOut: LogOut, close: () => void) {
  return <Action title="Logout" icon={Icon.Logout} style={Action.Style.Destructive} onAction={() => logOut(close)} />;
}

/**
 * After PowerShell's commands, which the extension can't follow: reads what they left of the lock, so that Login's
 * actions and the delay they start from are current, then the screen closes. When pass-cli can't tell, e.g. offline,
 * the screen says why and stays for another try, and Login keeps what it knew.
 */
function useCheckAgain({ onChanged, onLoggedOut }: LockViewProps, close: () => void) {
  const [isChecking, setIsChecking] = useState(false);
  const checkAgain = async () => {
    setIsChecking(true);
    try {
      onChanged(await getSessionLock());
      close();
    } catch (error) {
      const isEnded = error instanceof PassCliError && error.type === "not_authenticated";
      await showToast({
        style: Toast.Style.Failure,
        ...(isEnded
          ? LOGGED_OUT
          : { title: "Couldn't Check Lock", message: error instanceof Error ? error.message : String(error) }),
      });
      if (isEnded) {
        onLoggedOut();
        close();
      }
    } finally {
      setIsChecking(false);
    }
  };
  return {
    isChecking,
    checkAgainAction: (
      <Action
        title="Check Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={checkAgain}
      />
    ),
  };
}

function delayItems(current?: number) {
  return delayChoices(current).map((seconds) => (
    <Form.Dropdown.Item key={seconds} value={String(seconds)} title={delayLabel(seconds)} />
  ));
}

/**
 * Where the extension can't type the code at pass-cli's prompt: the commands to run in a terminal instead, to change
 * the lock's delay, or to create a lock when the session has none: nothing then has a code to forget.
 */
function LockDelayCommandView({
  lockAfterSeconds,
  logOut,
  ...callbacks
}: LockViewProps & { lockAfterSeconds?: number; logOut?: LogOut }) {
  const close = useClose();
  const { isChecking, checkAgainAction } = useCheckAgain(callbacks, close);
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
      isLoading={isChecking}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Copy ${name}`} icon={Icon.Clipboard} onSubmit={handleSubmit} />
          {checkAgainAction}
          {logOut && logOutAction(logOut, close)}
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.delay} title="Lock After">
        {delayItems(lockAfterSeconds)}
      </Form.Dropdown>
      <Form.Description text={MAX_DELAY} />
      <Form.Description
        text={
          hasLock
            ? `${RUN_COMMANDS}. ${FORGOT_CODE}`
            : "Copy the command, run it in PowerShell and enter your lock code when asked."
        }
      />
    </Form>
  );
}

/** The same, for a change with nothing to choose first. */
function LockCommandsView({
  title,
  text,
  commands,
  logOut,
  ...callbacks
}: CodeViewProps & { title: string; text: string; commands: () => Promise<string> }) {
  const close = useClose();
  const { isChecking, checkAgainAction } = useCheckAgain(callbacks, close);
  const copy = async () => {
    await Clipboard.copy(await commands());
    await showHUD("Commands Copied");
  };
  return (
    <Form
      navigationTitle={title}
      isLoading={isChecking}
      actions={
        <ActionPanel>
          <Action title="Copy Commands" icon={Icon.Clipboard} onAction={copy} />
          {checkAgainAction}
          {logOutAction(logOut, close)}
        </ActionPanel>
      }
    >
      <Form.Description text={`${text} ${FORGOT_CODE}`} />
    </Form>
  );
}

/** Changes how long the session may stay unused before it locks, with the same code. */
function ChangeLockDelayForm({ lockAfterSeconds, logOut, ...callbacks }: CodeViewProps & { lockAfterSeconds: number }) {
  const { isBusy, attempt, create, close } = useLockAttempts(callbacks);
  const removedLock = useRemovedLock(create);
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
      if (result.state === "changed") {
        return { title: "Lock Delay Changed", lock: { hasLock: true, lockAfterSeconds: seconds } };
      }
      removedLock.keep(toast, result.reason, code, seconds);
      callbacks.onChanged({ hasLock: false });
      return undefined;
    });

  if (removedLock.isRemoved) {
    return lockRemovedForm("Change Lock Delay", "the same code", isBusy, removedLock.createAgain);
  }

  return (
    <Form
      navigationTitle="Change Lock Delay"
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Change Lock Delay" icon={Icon.Clock} onSubmit={handleSubmit} />
          {logOutAction(logOut, close)}
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.delay} title="Lock After">
        {delayItems(lockAfterSeconds)}
      </Form.Dropdown>
      <Form.Description text={MAX_DELAY} />
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Enter your lock code" />
      <Form.Description text={`Your lock code stays the same. ${FORGOT_CODE}`} />
    </Form>
  );
}

/** Changes the lock's code, with the same delay. */
function ChangeLockCodeForm({ lockAfterSeconds, logOut, ...callbacks }: CodeViewProps & { lockAfterSeconds: number }) {
  const { isBusy, attempt, create, close } = useLockAttempts(callbacks);
  const removedLock = useRemovedLock(create);
  const { handleSubmit, itemProps, setValue, values } = useForm<{
    code: string;
    newCode: string;
    confirmation: string;
  }>({
    initialValues: { code: "", newCode: "", confirmation: "" },
    validation: {
      code: (value) => (value ? undefined : "Enter your lock code"),
      // pass-cli leaves out the spaces around a code.
      newCode: (value) => (value?.trim() ? undefined : "Choose a new lock code"),
      confirmation: (value): string | undefined => (value === values.newCode ? undefined : "The codes don't match"),
    },
    onSubmit: ({ code, newCode }) => change(code, newCode),
  });

  const change = (code: string, newCode: string) =>
    attempt({ running: "Changing Lock Code", failed: "Couldn't Change Lock Code" }, async (toast) => {
      // Whatever happens, no code stays on screen.
      setValue("code", "");
      setValue("newCode", "");
      setValue("confirmation", "");
      const result = await changeLockCode(code, newCode, lockAfterSeconds);
      if (result.state === "changed") return { title: "Lock Code Changed", lock: { hasLock: true, lockAfterSeconds } };
      removedLock.keep(toast, result.reason, newCode, lockAfterSeconds);
      callbacks.onChanged({ hasLock: false });
      return undefined;
    });

  if (removedLock.isRemoved) {
    return lockRemovedForm("Change Lock Code", "your new code", isBusy, removedLock.createAgain);
  }

  return (
    <Form
      navigationTitle="Change Lock Code"
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Change Lock Code" icon={Icon.Key} onSubmit={handleSubmit} />
          {logOutAction(logOut, close)}
        </ActionPanel>
      }
    >
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Enter your lock code" />
      <Form.PasswordField {...itemProps.newCode} title="New Lock Code" placeholder="Choose a new lock code" />
      <Form.PasswordField {...itemProps.confirmation} title="Confirm New Lock Code" placeholder="Enter it again" />
      <Form.Description text={FORGOT_CODE} />
    </Form>
  );
}

/** Removes the session's lock. */
function RemoveLockForm({ logOut, ...callbacks }: CodeViewProps) {
  const { isBusy, attempt, close } = useLockAttempts(callbacks);
  const { handleSubmit, itemProps, setValue } = useForm<{ code: string }>({
    initialValues: { code: "" },
    validation: { code: (value) => (value ? undefined : "Enter your lock code") },
    onSubmit: ({ code }) =>
      attempt({ running: "Removing Lock", failed: "Couldn't Remove Lock" }, async () => {
        // Whatever happens, the code doesn't stay on screen.
        setValue("code", "");
        await removeLock(code);
        return { title: "Lock Removed", lock: { hasLock: false } };
      }),
  });

  return (
    <Form
      navigationTitle="Remove Lock"
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Remove Lock" icon={Icon.LockDisabled} onSubmit={handleSubmit} />
          {logOutAction(logOut, close)}
        </ActionPanel>
      }
    >
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Enter your lock code" />
      <Form.Description text={`${NO_LOCK} ${FORGOT_CODE}`} />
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
      <Form.Description text={MAX_DELAY} />
      <Form.PasswordField {...itemProps.code} title="Lock Code" placeholder="Choose a lock code" />
      <Form.PasswordField {...itemProps.confirmation} title="Confirm Lock Code" placeholder="Enter it again" />
      <Form.Description text="If you forget this code, the only way out is Logout, then a new login." />
    </Form>
  );
}

const canTypeCode = process.platform === "darwin";

type CurrentLockViewProps = CodeViewProps & { lockAfterSeconds?: number };

export function ChangeLockDelayView({ lockAfterSeconds, ...props }: CurrentLockViewProps) {
  const current = lockAfterSeconds ?? DEFAULT_LOCK_DELAY;
  if (!canTypeCode) {
    return <LockDelayCommandView lockAfterSeconds={current} {...props} />;
  }
  return <ChangeLockDelayForm lockAfterSeconds={current} {...props} />;
}

export function ChangeLockCodeView({ lockAfterSeconds, ...props }: CurrentLockViewProps) {
  const current = lockAfterSeconds ?? DEFAULT_LOCK_DELAY;
  if (!canTypeCode) {
    return (
      <LockCommandsView
        title="Change Lock Code"
        text={`${RUN_COMMANDS}, then your new code once they ask for it.`}
        commands={() => lockCodeCommand(current)}
        {...props}
      />
    );
  }
  return <ChangeLockCodeForm lockAfterSeconds={current} {...props} />;
}

export function RemoveLockView(props: CodeViewProps) {
  if (!canTypeCode) {
    return (
      <LockCommandsView
        title="Remove Lock"
        text={`${RUN_COMMANDS}. ${NO_LOCK}`}
        commands={removeLockCommand}
        {...props}
      />
    );
  }
  return <RemoveLockForm {...props} />;
}

export function CreateLockView(callbacks: LockViewProps) {
  // Only the callbacks: without a lock, there's no delay in use and no code to forget.
  if (!canTypeCode) return <LockDelayCommandView onChanged={callbacks.onChanged} onLoggedOut={callbacks.onLoggedOut} />;
  return <CreateLockForm {...callbacks} />;
}
