import { Action, ActionPanel, Detail, environment, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { metronomeMarkdown } from "./metronome-display";
import {
  enginePid,
  ensureEngine,
  lastEngineError,
  readConfig,
  readStatus,
  stopEngine,
  writeConfig,
} from "./metronome-engine";
import {
  beatAt,
  clampBpm,
  clampVolume,
  MAX_BPM,
  meterLabel,
  METERS,
  MIN_BPM,
  PRESET_TEMPOS,
  registerTap,
  soundOf,
  SOUNDS,
  SUBDIVISIONS,
  TAP_RESET_MS,
  tempoName,
  type MetronomeConfig,
} from "./metronome-model";

const presetTitle = (bpm: number) => `${bpm} BPM · ${tempoName(bpm)}`;

function initialState() {
  const config = readConfig();
  const running = config.playing && enginePid() !== null;
  return { config: { ...config, playing: running }, running };
}

export default function Command() {
  const [initial] = useState(initialState);
  const [config, setConfig] = useState<MetronomeConfig>(initial.config);
  const [running, setRunning] = useState(initial.running);
  const [beat, setBeat] = useState<{ beat: number; abs: number } | null>(null);
  const [tapCount, setTapCount] = useState(0);
  const configRef = useRef(config);
  const taps = useRef<number[]>([]);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Saves first and changes the displayed settings only once the save succeeded. Returns false on failure. */
  function update(patch: Partial<MetronomeConfig>): boolean {
    const next = { ...configRef.current, ...patch };
    try {
      writeConfig(next);
    } catch (error) {
      void showFailureToast(error, { title: "Could not save the setting" });
      return false;
    }
    configRef.current = next;
    setConfig(next);
    return true;
  }

  async function start() {
    if (!update({ playing: true })) return;
    try {
      await ensureEngine();
      setRunning(true);
    } catch (error) {
      update({ playing: false });
      setRunning(false);
      void showFailureToast(error, { title: "Could not start the metronome" });
    }
  }

  function stop() {
    if (!update({ playing: false })) return;
    stopEngine();
    setRunning(false);
    setBeat(null);
  }

  // Follows the beats played by the engine to animate the display.
  useEffect(() => {
    if (!running) return;
    const startedAt = Date.now();
    let status = readStatus();
    let lastRead = 0;
    let lastCheck = Date.now();
    let shown = "";
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - lastRead > 100) {
        status = readStatus() ?? status;
        lastRead = now;
      }
      if (now - lastCheck > 1000) {
        lastCheck = now;
        if (now - startedAt > 2500 && enginePid() === null) {
          const error = lastEngineError();
          configRef.current = { ...configRef.current, playing: false };
          setConfig(configRef.current);
          setRunning(false);
          setBeat(null);
          void showToast({
            style: Toast.Style.Failure,
            title: "The metronome stopped",
            message: error ?? undefined,
          });
          return;
        }
      }
      const current = status ? beatAt(status, now) : null;
      const key = current ? `${current.beat}:${current.abs}` : "";
      if (key !== shown) {
        shown = key;
        setBeat(current);
      }
    }, 25);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => () => clearTimeout(tapTimer.current), []);

  function tap() {
    const result = registerTap(taps.current, Date.now());
    taps.current = result.taps;
    setTapCount(result.taps.length);
    clearTimeout(tapTimer.current);
    tapTimer.current = setTimeout(() => setTapCount(0), TAP_RESET_MS);
    if (result.bpm) update({ bpm: result.bpm });
  }

  const setBpm = (bpm: number) => update({ bpm: clampBpm(bpm) });
  const setVolume = (volume: number) => update({ volume: clampVolume(volume) });
  const sound = soundOf(config.sound);

  return (
    <Detail
      markdown={metronomeMarkdown({
        config,
        running,
        beat: beat?.beat ?? null,
        abs: beat?.abs ?? 0,
        taps: tapCount,
        dark: environment.appearance === "dark",
      })}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title={running ? "Stop" : "Start"}
              icon={running ? Icon.StopFilled : Icon.PlayFilled}
              onAction={running ? stop : start}
            />
            <Action.Push
              title="Enter Tempo…"
              icon={Icon.TextCursor}
              target={<TempoForm bpm={config.bpm} onSubmit={setBpm} />}
            />
            <Action
              title="Tap Tempo"
              icon={Icon.Fingerprint}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={tap}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Tempo">
            <Action
              title="Increase Tempo by 1"
              icon={Icon.ChevronUp}
              shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
              onAction={() => setBpm(configRef.current.bpm + 1)}
            />
            <Action
              title="Decrease Tempo by 1"
              icon={Icon.ChevronDown}
              shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
              onAction={() => setBpm(configRef.current.bpm - 1)}
            />
            <Action
              title="Increase Tempo by 5"
              icon={Icon.ArrowUp}
              shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
              onAction={() => setBpm(configRef.current.bpm + 5)}
            />
            <Action
              title="Decrease Tempo by 5"
              icon={Icon.ArrowDown}
              shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
              onAction={() => setBpm(configRef.current.bpm - 5)}
            />
            <ActionPanel.Submenu title="Common Tempos" icon={Icon.Gauge} shortcut={{ modifiers: ["cmd"], key: "b" }}>
              {PRESET_TEMPOS.map((bpm) => (
                <Action
                  key={bpm}
                  title={presetTitle(bpm)}
                  icon={bpm === config.bpm ? Icon.Checkmark : Icon.Circle}
                  onAction={() => setBpm(bpm)}
                />
              ))}
            </ActionPanel.Submenu>
          </ActionPanel.Section>
          <ActionPanel.Section title="Sound">
            <ActionPanel.Submenu title="Select Sound" icon={Icon.Music} shortcut={{ modifiers: ["cmd"], key: "j" }}>
              {SOUNDS.map((s) => (
                <Action
                  key={s.id}
                  title={s.title}
                  icon={s.id === config.sound ? Icon.Checkmark : Icon.Circle}
                  onAction={() => update({ sound: s.id })}
                />
              ))}
            </ActionPanel.Submenu>
            <ActionPanel.Submenu
              title="Select Time Signature"
              icon={Icon.BarChart}
              shortcut={{ modifiers: ["cmd"], key: "m" }}
            >
              {METERS.map((beats) => (
                <Action
                  key={beats}
                  title={meterLabel(beats)}
                  icon={beats === config.beats ? Icon.Checkmark : Icon.Circle}
                  onAction={() => update({ beats })}
                />
              ))}
            </ActionPanel.Submenu>
            {!sound.drums && (
              <ActionPanel.Submenu
                title="Select Subdivision"
                icon={Icon.Layers}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
              >
                {SUBDIVISIONS.map((s) => (
                  <Action
                    key={s.value}
                    title={s.title}
                    icon={s.value === config.subdivision ? Icon.Checkmark : Icon.Circle}
                    onAction={() => update({ subdivision: s.value })}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Volume">
            <Action
              title="Increase Volume"
              icon={Icon.SpeakerUp}
              shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
              onAction={() => setVolume(configRef.current.volume + 5)}
            />
            <Action
              title="Decrease Volume"
              icon={Icon.SpeakerDown}
              shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
              onAction={() => setVolume(configRef.current.volume - 5)}
            />
            <ActionPanel.Submenu
              title="Set Volume"
              icon={Icon.SpeakerHigh}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            >
              {[100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0].map((v) => (
                <Action
                  key={v}
                  title={v === 0 ? "Muted" : `${v}%`}
                  icon={v === config.volume ? Icon.Checkmark : Icon.Circle}
                  onAction={() => setVolume(v)}
                />
              ))}
            </ActionPanel.Submenu>
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function TempoForm(props: { bpm: number; onSubmit: (bpm: number) => boolean }) {
  const { pop } = useNavigation();
  const parse = (value?: string) => Number((value ?? "").replace(",", "."));
  const { handleSubmit, itemProps } = useForm<{ bpm: string }>({
    initialValues: { bpm: String(props.bpm) },
    validation: {
      bpm: (value) => {
        const bpm = parse(value);
        if (!Number.isFinite(bpm) || bpm <= 0) return "Enter a number, for example 96";
      },
    },
    onSubmit: (values) => {
      if (props.onSubmit(parse(values.bpm))) pop();
    },
  });
  return (
    <Form
      navigationTitle="Enter Tempo"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Tempo" icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Tempo (BPM)" placeholder={`Between ${MIN_BPM} and ${MAX_BPM}`} {...itemProps.bpm} />
    </Form>
  );
}
