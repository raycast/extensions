import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useCachedState, useForm } from "@raycast/utils";
import { fileManager, fileState$ } from "../managers/fileManager";
import { formatDb } from "../utils/ffmpeg";

/** Parses a number field ("−" and "," accepted); NaN when it isn't a number. */
function toNumber(value: string | undefined) {
  const text = (value ?? "").trim().replace(",", ".").replace("−", "-");
  return text === "" ? NaN : Number(text);
}

/** useForm validator for a number between min and max. */
const numberIn = (min: number, max: number) => (value: string | undefined) => {
  const number = toNumber(value);
  if (!Number.isFinite(number)) return "Enter a number";
  if (number < min || number > max) return `Use ${min} to ${max}`;
};

/**
 * Shared form logic: values are validated by useForm, remembered between runs, and the form
 * stays open (with its values) when the job didn't write a file.
 */
function useJobForm<T extends Form.Values>(
  key: string,
  defaults: T,
  validation: Parameters<typeof useForm<T>>[0]["validation"],
  run: (values: T) => Promise<boolean>,
) {
  const { pop } = useNavigation();
  const processing = fileState$.processing.use();
  const [saved, setSaved] = useCachedState<T>(key, defaults);
  const form = useForm<T>({
    initialValues: saved,
    validation,
    onSubmit: async (values) => {
      setSaved(values);
      if (await run(values)) {
        pop();
      }
      return false; // keep the entered values
    },
  });
  return { processing, ...form };
}

function CurrentLoudness() {
  const loudness = fileState$.loudness.use();
  return (
    <Form.Description
      title="Current"
      text={
        loudness
          ? `${formatDb(loudness.integrated, "LUFS")} · true peak ${formatDb(loudness.truePeak, "dBTP")} · sample peak ${formatDb(loudness.samplePeak, "dBFS")}`
          : "Not measured yet. It's measured first when you run this."
      }
    />
  );
}

type LoudnessValues = { targetLufs: string; ceilingDb: string; overCeiling: string };

export function NormalizeLoudnessForm() {
  const { processing, handleSubmit, itemProps } = useJobForm<LoudnessValues>(
    "normalize-lufs-form",
    { targetLufs: "-14", ceilingDb: "-1", overCeiling: "stop" },
    { targetLufs: numberIn(-70, 0), ceilingDb: numberIn(-20, 0) },
    (values) =>
      fileManager.audio.normalizeLoudness({
        targetLufs: toNumber(values.targetLufs),
        ceilingDb: toNumber(values.ceilingDb),
        useLimiter: values.overCeiling === "limit",
      }),
  );
  return (
    <Form
      navigationTitle="Normalize to LUFS"
      isLoading={processing}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Normalize" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <CurrentLoudness />
      <Form.TextField
        {...itemProps.targetLufs}
        title="Target Loudness (LUFS)"
        placeholder="-14"
        info="Integrated loudness, e.g. -14 for streaming, -16 for web and podcasts, -23 for EBU R128 broadcast."
      />
      <Form.TextField {...itemProps.ceilingDb} title="True Peak Ceiling (dBTP)" placeholder="-1" />
      <Form.Dropdown
        {...itemProps.overCeiling}
        title="If Peaks Go Over"
        info="Plain gain keeps the mix untouched. The limiter (two-pass loudnorm) changes the dynamics to reach the target."
      >
        <Form.Dropdown.Item value="stop" title="Stop and Tell Me" />
        <Form.Dropdown.Item value="limit" title="Use Limiter" />
      </Form.Dropdown>
      <Form.Description text="Writes a new file next to the original (suffix _-14LUFS etc.) in the same format." />
    </Form>
  );
}

type PeakValues = { peakTargetDb: string; peakType: string };

export function NormalizePeakForm() {
  const { processing, handleSubmit, itemProps } = useJobForm<PeakValues>(
    "normalize-db-form",
    { peakTargetDb: "-1", peakType: "sample" },
    { peakTargetDb: numberIn(-60, 0) },
    (values) =>
      fileManager.audio.normalizePeak({
        targetDb: toNumber(values.peakTargetDb),
        peakType: values.peakType === "true" ? "true" : "sample",
      }),
  );
  return (
    <Form
      navigationTitle="Normalize to dB"
      isLoading={processing}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Normalize" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <CurrentLoudness />
      <Form.TextField {...itemProps.peakTargetDb} title="Target Peak (dB)" placeholder="-1" />
      <Form.Dropdown {...itemProps.peakType} title="Peak Type">
        <Form.Dropdown.Item value="sample" title="Sample Peak (dBFS)" />
        <Form.Dropdown.Item value="true" title="True Peak (dBTP)" />
      </Form.Dropdown>
      <Form.Description text="Plain gain, no limiting. Writes a new file next to the original (suffix _peak-1dB etc.)." />
    </Form>
  );
}

type TrimValues = { trimWhere: string; thresholdDb: string; keepMs: string };

export function TrimSilenceForm() {
  const { processing, handleSubmit, itemProps } = useJobForm<TrimValues>(
    "trim-silence-form",
    { trimWhere: "both", thresholdDb: "-60", keepMs: "0" },
    { thresholdDb: numberIn(-120, -10), keepMs: numberIn(0, 5000) },
    (values) =>
      fileManager.audio.trimSilence({
        thresholdDb: toNumber(values.thresholdDb),
        where: values.trimWhere === "start" || values.trimWhere === "end" ? values.trimWhere : "both",
        keepMs: toNumber(values.keepMs),
      }),
  );
  return (
    <Form
      navigationTitle="Trim Silence"
      isLoading={processing}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Trim Silence" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.trimWhere} title="Trim">
        <Form.Dropdown.Item value="both" title="Start and End" />
        <Form.Dropdown.Item value="start" title="Start Only" />
        <Form.Dropdown.Item value="end" title="End Only" />
      </Form.Dropdown>
      <Form.TextField
        {...itemProps.thresholdDb}
        title="Silence Below (dBFS)"
        placeholder="-60"
        info="Anything quieter than this on all channels counts as silence. Lower it to keep quiet reverb tails."
      />
      <Form.TextField
        {...itemProps.keepMs}
        title="Keep (ms)"
        placeholder="0"
        info="Silence to leave before the first sound and after the last one."
      />
      <Form.Description text="Silence in the middle is kept. Writes a new file next to the original (suffix _trimmed)." />
    </Form>
  );
}
