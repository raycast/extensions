import {
  Action,
  ActionPanel,
  Detail,
  environment,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { Capture } from "./audio";
import { frequencyToNote, type Reading } from "./detector";
import { listInputs } from "./devices";
import { tunerMarkdown, type DisplayState } from "./tuner-display";

// Stored as a raw string, compatible with selections saved by earlier versions.
const STORAGE_KEY = "selectedAudioDevice";
const EMPTY: Reading = { db: -100, peak: 0, pitch: null, clarity: 0 };

export default function Command() {
  const { push } = useNavigation();
  const saved = usePromise(async () => (await LocalStorage.getItem<string>(STORAGE_KEY)) ?? "");
  const inputs = usePromise(listInputs);
  const [device, setDevice] = useState<string>();
  const [picking, setPicking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading>(EMPTY);
  const [warming, setWarming] = useState(true);
  const [restart, setRestart] = useState(0);
  const prompted = useRef(false);

  // The saved choice is read once. Refreshing the input list never replaces the current choice.
  useEffect(() => {
    if (device === undefined && !saved.isLoading) setDevice(saved.data ?? "");
  }, [device, saved.isLoading, saved.data]);

  const disconnected = !!device && inputs.data !== undefined && !inputs.data.some((d) => d.name === device);
  const notice = disconnected ? `The input "${device}" is disconnected. Select another input.` : undefined;
  const ready = device !== undefined && (inputs.data !== undefined || inputs.error !== undefined) && !disconnected;

  async function choose(name: string) {
    try {
      await LocalStorage.setItem(STORAGE_KEY, name);
      setDevice(name);
      setCaptureError(null);
      setPaused(false);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save the audio input" });
    }
  }

  const picker = () => (
    <AudioInputPicker
      current={device ?? ""}
      notice={notice}
      onSelect={choose}
      onOpen={() => setPicking(true)}
      onClose={() => {
        setPicking(false);
        inputs.revalidate();
      }}
    />
  );

  // A disconnected saved input opens the picker once, as a pushed screen.
  useEffect(() => {
    if (disconnected && !prompted.current) {
      prompted.current = true;
      push(picker());
    }
  }, [disconnected]);

  useEffect(() => {
    if (!ready || picking || paused) return;
    let cancelled = false;
    let lastUI = 0;
    let firstFrame = 0;
    let lastValid = 0;
    let stablePitch: number | null = null;
    let recent: number[] = [];
    let recentMidi: number | undefined;
    setReading(EMPTY);
    setCaptureError(null);
    setWarming(true);
    const capture = new Capture({
      device: device ?? "",
      onError: (message) => {
        if (!cancelled) setCaptureError(message);
      },
      onReading: (raw) => {
        if (cancelled) return;
        const now = Date.now();
        firstFrame ||= now;
        const warm = now - firstFrame < 1200;
        if (raw.pitch && !warm) {
          const midi = frequencyToNote(raw.pitch).midi;
          if (recentMidi !== midi) {
            recent = [];
            recentMidi = midi;
          }
          recent.push(raw.pitch);
          recent = recent.slice(-3);
          if (recent.length >= 2) {
            stablePitch = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
            lastValid = now;
          }
        } else {
          recent = [];
          recentMidi = undefined;
        }
        if (now - lastValid > 600) stablePitch = null;
        if (now - lastUI >= 100) {
          lastUI = now;
          setWarming(warm);
          setReading({ ...raw, pitch: warm ? null : stablePitch });
        }
      },
    });
    void capture.start();
    return () => {
      cancelled = true;
      void capture.stop();
    };
  }, [device, ready, picking, paused, restart]);

  const loading = device === undefined || inputs.isLoading;
  const error = captureError ?? notice ?? null;
  const state: DisplayState = error
    ? "error"
    : paused
      ? "paused"
      : !ready
        ? "loading"
        : warming
          ? "warming"
          : "listening";
  const markdown = tunerMarkdown({
    ...reading,
    device: device ?? "",
    state,
    dark: environment.appearance === "dark",
  });
  return (
    <Detail
      isLoading={loading}
      markdown={error ? `## Audio Capture Failed\n\n${error.slice(0, 600)}` : markdown}
      actions={
        <ActionPanel>
          <Action
            title={paused ? "Resume Listening" : "Pause Listening"}
            icon={paused ? Icon.Play : Icon.Pause}
            onAction={() => setPaused((v) => !v)}
          />
          <Action.Push title="Select Audio Input Device" icon={Icon.Microphone} target={picker()} />
          <Action
            title="Restart Capture"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              setPaused(false);
              setCaptureError(null);
              inputs.revalidate();
              setRestart((n) => n + 1);
            }}
          />
        </ActionPanel>
      }
    />
  );
}

function AudioInputPicker(props: {
  current: string;
  notice?: string;
  onSelect: (name: string) => Promise<void>;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { pop } = useNavigation();
  const { data: devices = [], isLoading, revalidate } = usePromise(listInputs);
  const { onOpen, onClose } = props;

  // The tuner releases the input while this screen is open, including when it is closed with Esc.
  useEffect(() => {
    onOpen();
    return onClose;
  }, [onOpen, onClose]);

  const actions = (name: string) => (
    <ActionPanel>
      <Action
        title="Select This Device"
        icon={Icon.Checkmark}
        onAction={async () => {
          await props.onSelect(name);
          pop();
        }}
      />
      {name && <Action.CopyToClipboard title="Copy Device Name" content={name} />}
      <Action
        title="Refresh Audio Inputs"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} navigationTitle="Select Audio Input" searchBarPlaceholder="Search audio inputs…">
      <List.Section title={props.notice ?? "Audio input used only by this tuner"}>
        {devices.map((d) => (
          <List.Item
            key={d.name}
            title={d.name}
            subtitle={`${d.manufacturer} · ${d.channels} channel(s)`}
            icon={Icon.Microphone}
            accessories={d.name === props.current ? [{ icon: Icon.Checkmark, tooltip: "Selected Input" }] : []}
            actions={actions(d.name)}
          />
        ))}
        {!isLoading && (
          <List.Item
            title="System Default Input"
            subtitle="Follows macOS audio settings"
            icon={Icon.Desktop}
            accessories={props.current === "" ? [{ icon: Icon.Checkmark, tooltip: "Selected Input" }] : []}
            actions={actions("")}
          />
        )}
      </List.Section>
    </List>
  );
}
