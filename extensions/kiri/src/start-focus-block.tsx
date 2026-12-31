import {
  Action,
  ActionPanel,
  closeMainWindow,
  Form,
  Icon,
  type LaunchProps,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useRef } from "react";
import ConnectView from "./components/ConnectView";
import { lockedSoundCount, playableSounds, refreshMe } from "./lib/account";
import { PRICING_URL } from "./lib/api";
import { defaultFocusMinutes, refreshMenuBar, SoundError, startFocus, tick } from "./lib/engine";
import { isCached } from "./lib/sound";
import { getLastSound, getTimer, setLastSound } from "./lib/storage";
import { formatClock, formatMinutes, parseMinutes, remainingMs } from "./lib/timer";

const PRESETS = ["25", "50", "90"];
const CUSTOM = "custom";
const NO_SOUND = "none";
const MINUTES_ERROR = "Enter whole minutes from 1 to 120";

interface Values {
  length: string;
  customMinutes: string;
  task: string;
  sound: string;
}

/** Optional prefill, for deeplinks and scripts: raycast://extensions/Project-Kiri/kiri/start-focus-block?context=… */
interface Prefill {
  task?: string;
  minutes?: number;
  sound?: string;
}

async function load() {
  await tick();
  const [connection, running, lastSound] = await Promise.all([refreshMe(), getTimer(), getLastSound()]);
  return { connection, running, lastSound };
}

export default function Command(props: LaunchProps<{ launchContext?: Prefill }>) {
  const prefill = props.launchContext ?? {};
  const prefillMinutes = typeof prefill.minutes === "number" ? String(prefill.minutes) : "";
  const preferred = prefillMinutes && parseMinutes(prefillMinutes) ? prefillMinutes : String(defaultFocusMinutes());

  const initialLength = PRESETS.includes(preferred) ? preferred : CUSTOM;
  const lengthRef = useRef(initialLength);
  const { handleSubmit, itemProps, values, setValue } = useForm<Values>({
    initialValues: {
      length: initialLength,
      customMinutes: PRESETS.includes(preferred) ? "" : preferred,
      task: typeof prefill.task === "string" ? prefill.task : "",
      sound: NO_SOUND,
    },
    validation: {
      // Checked only while "Custom…" is picked (the field is hidden otherwise).
      customMinutes: (value): string | undefined =>
        lengthRef.current === CUSTOM && !parseMinutes(value) ? MINUTES_ERROR : undefined,
    },
    onSubmit: submit,
  });

  lengthRef.current = values.length;
  const soundApplied = useRef(false);

  const { data, isLoading, revalidate } = usePromise(load, [], {
    onData: ({ connection, lastSound }) => {
      // Apply the saved sound once; later reloads (e.g. after connecting) must not undo the user's pick.
      if (soundApplied.current) return;
      soundApplied.current = true;
      // Preselect the prefilled or last sound when this account can play it; keep a sound already picked.
      const options = playableSounds(connection?.me ?? null);
      const wanted = typeof prefill.sound === "string" ? prefill.sound : lastSound;
      const initial = wanted && options.some((s) => s.key === wanted) ? wanted : NO_SOUND;
      setValue("sound", (current) => (current && current !== NO_SOUND ? current : initial));
    },
    failureToastOptions: { title: "Could not load Kiri" },
  });

  const connection = data?.connection ?? null;
  const running = data?.running ?? null;
  const sounds = playableSounds(connection?.me ?? null);
  const locked = lockedSoundCount(connection?.me ?? null);
  const lockedLabels = (connection?.me?.sounds ?? [])
    .filter((s) => !s.available)
    .map((s) => s.label.toLowerCase())
    .join(", ");

  async function submit(form: Values) {
    const minutes = form.length === CUSTOM ? parseMinutes(form.customMinutes) : Number(form.length);
    if (!minutes) return false;
    const key = form.sound === NO_SOUND ? "" : form.sound;
    await setLastSound(key);
    const toast =
      key && !isCached(key)
        ? await showToast({ style: Toast.Style.Animated, title: "Getting the sound ready…" })
        : undefined;
    try {
      await startFocus(minutes, form.task, key);
    } catch (error) {
      await toast?.hide();
      await showFailureToast(error, {
        title: error instanceof SoundError ? "The block started without sound" : "Could not start the block",
      });
      return false;
    }
    await toast?.hide();
    const shown = await refreshMenuBar();
    await closeMainWindow();
    await showHUD(
      shown
        ? `Focus block started · ${formatMinutes(minutes)}`
        : `Focus block started · ${formatMinutes(minutes)}. Run Kiri Timer to see the countdown.`,
    );
    await popToRoot();
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Focus Block" icon={Icon.Play} onSubmit={handleSubmit} />
          {!isLoading && !connection && (
            <Action.Push
              title="Connect Kiri Account"
              icon={Icon.Link}
              target={
                <ConnectView
                  onConnected={async () => {
                    await refreshMe(true);
                    await revalidate();
                  }}
                />
              }
            />
          )}
          {locked > 0 && <Action.OpenInBrowser title="See Kiri Lifetime" url={PRICING_URL} />}
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {running && (
        <Form.Description
          title="Running"
          text={`A ${running.phase === "focus" ? "focus block" : "break"} has ${formatClock(remainingMs(running, Date.now()))} left. Starting a new block replaces it.`}
        />
      )}
      <Form.Dropdown title="Length" {...itemProps.length}>
        {PRESETS.map((m) => (
          <Form.Dropdown.Item key={m} value={m} title={`${m} minutes`} />
        ))}
        <Form.Dropdown.Item value={CUSTOM} title="Custom…" />
      </Form.Dropdown>
      {values.length === CUSTOM && (
        <Form.TextField title="Minutes" placeholder="1 to 120" {...itemProps.customMinutes} />
      )}
      <Form.TextField title="Task" placeholder="What will you work on? (optional)" {...itemProps.task} />
      <Form.Dropdown title="Sound" {...itemProps.sound}>
        <Form.Dropdown.Item value={NO_SOUND} title="No Sound" icon={Icon.SpeakerOff} />
        {sounds.map((s) => (
          <Form.Dropdown.Item key={s.key} value={s.key} title={s.label} icon={Icon.SpeakerOn} />
        ))}
      </Form.Dropdown>
      {!isLoading && !connection && (
        <Form.Description text="Brown noise plays without an account. Connect a free Kiri account (in the actions) to add rain and save your blocks to your Kiri history." />
      )}
      {!isLoading && connection && locked > 0 && (
        <Form.Description
          text={`Kiri Lifetime adds ${locked === 1 ? "1 more sound" : `${locked} more sounds`}: ${lockedLabels}.`}
        />
      )}
    </Form>
  );
}
