import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useState } from "react";
import { fileManager, fileState$ } from "../managers/fileManager";
import { formatDb } from "../utils/ffmpeg";

type Errors = Record<string, string | undefined>;

/** Parses a number field; returns an error message when it's missing or out of range. */
function readNumber(value: string, min: number, max: number): { value: number; error?: string } {
  const number = Number(value.trim().replace(",", ".").replace("−", "-"));
  if (value.trim() === "" || !Number.isFinite(number)) {
    return { value: NaN, error: "Enter a number" };
  }
  if (number < min || number > max) {
    return { value: number, error: `Use ${min} to ${max}` };
  }
  return { value: number };
}

function useJobForm() {
  const { pop } = useNavigation();
  const processing = fileState$.processing.use();
  const [errors, setErrors] = useState<Errors>({});
  const clear = (id: string) => () => errors[id] && setErrors({ ...errors, [id]: undefined });
  /** Runs the job; leaves the form open when it didn't write a file, so the values can be changed. */
  const submit = async (fields: Record<string, { value: number; error?: string }>, run: () => Promise<boolean>) => {
    const next = Object.fromEntries(Object.entries(fields).map(([id, field]) => [id, field.error]));
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    if (await run()) pop();
  };
  return { processing, errors, clear, submit };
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

export function NormalizeLoudnessForm() {
  const { processing, errors, clear, submit } = useJobForm();
  return (
    <Form
      navigationTitle="Normalize to LUFS"
      isLoading={processing}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Normalize"
            onSubmit={(values: { targetLufs: string; ceilingDb: string; overCeiling: string }) => {
              const target = readNumber(values.targetLufs, -70, 0);
              const ceiling = readNumber(values.ceilingDb, -20, 0);
              submit({ targetLufs: target, ceilingDb: ceiling }, () =>
                fileManager.audio.normalizeLoudness({
                  targetLufs: target.value,
                  ceilingDb: ceiling.value,
                  useLimiter: values.overCeiling === "limit",
                }),
              );
            }}
          />
        </ActionPanel>
      }
    >
      <CurrentLoudness />
      <Form.TextField
        id="targetLufs"
        title="Target Loudness (LUFS)"
        placeholder="-14"
        defaultValue="-14"
        info="Integrated loudness, e.g. -14 for streaming, -16 for web and podcasts, -23 for EBU R128 broadcast."
        error={errors.targetLufs}
        onChange={clear("targetLufs")}
        storeValue
      />
      <Form.TextField
        id="ceilingDb"
        title="True Peak Ceiling (dBTP)"
        placeholder="-1"
        defaultValue="-1"
        error={errors.ceilingDb}
        onChange={clear("ceilingDb")}
        storeValue
      />
      <Form.Dropdown
        id="overCeiling"
        title="If Peaks Go Over"
        info="Plain gain keeps the mix untouched. The limiter (two-pass loudnorm) changes the dynamics to reach the target."
        defaultValue="stop"
        storeValue
      >
        <Form.Dropdown.Item value="stop" title="Stop and Tell Me" />
        <Form.Dropdown.Item value="limit" title="Use Limiter" />
      </Form.Dropdown>
      <Form.Description text="Writes a new file next to the original (suffix _-14LUFS etc.) in the same format." />
    </Form>
  );
}

export function NormalizePeakForm() {
  const { processing, errors, clear, submit } = useJobForm();
  return (
    <Form
      navigationTitle="Normalize to dB"
      isLoading={processing}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Normalize"
            onSubmit={(values: { peakTargetDb: string; peakType: string }) => {
              const target = readNumber(values.peakTargetDb, -60, 0);
              submit({ peakTargetDb: target }, () =>
                fileManager.audio.normalizePeak({
                  targetDb: target.value,
                  peakType: values.peakType === "true" ? "true" : "sample",
                }),
              );
            }}
          />
        </ActionPanel>
      }
    >
      <CurrentLoudness />
      <Form.TextField
        id="peakTargetDb"
        title="Target Peak (dB)"
        placeholder="-1"
        defaultValue="-1"
        error={errors.peakTargetDb}
        onChange={clear("peakTargetDb")}
        storeValue
      />
      <Form.Dropdown id="peakType" title="Peak Type" defaultValue="sample" storeValue>
        <Form.Dropdown.Item value="sample" title="Sample Peak (dBFS)" />
        <Form.Dropdown.Item value="true" title="True Peak (dBTP)" />
      </Form.Dropdown>
      <Form.Description text="Plain gain, no limiting. Writes a new file next to the original (suffix _peak-1dB etc.)." />
    </Form>
  );
}

export function TrimSilenceForm() {
  const { processing, errors, clear, submit } = useJobForm();
  return (
    <Form
      navigationTitle="Trim Silence"
      isLoading={processing}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Trim Silence"
            onSubmit={(values: { thresholdDb: string; trimWhere: string; keepMs: string }) => {
              const threshold = readNumber(values.thresholdDb, -120, -10);
              const keep = readNumber(values.keepMs, 0, 5000);
              const where = values.trimWhere === "start" || values.trimWhere === "end" ? values.trimWhere : "both";
              submit({ thresholdDb: threshold, keepMs: keep }, () =>
                fileManager.audio.trimSilence({ thresholdDb: threshold.value, where, keepMs: keep.value }),
              );
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="trimWhere" title="Trim" defaultValue="both" storeValue>
        <Form.Dropdown.Item value="both" title="Start and End" />
        <Form.Dropdown.Item value="start" title="Start Only" />
        <Form.Dropdown.Item value="end" title="End Only" />
      </Form.Dropdown>
      <Form.TextField
        id="thresholdDb"
        title="Silence Below (dBFS)"
        placeholder="-60"
        defaultValue="-60"
        info="Anything quieter than this on all channels counts as silence. Lower it to keep quiet reverb tails."
        error={errors.thresholdDb}
        onChange={clear("thresholdDb")}
        storeValue
      />
      <Form.TextField
        id="keepMs"
        title="Keep (ms)"
        placeholder="0"
        defaultValue="0"
        info="Silence to leave before the first sound and after the last one."
        error={errors.keepMs}
        onChange={clear("keepMs")}
        storeValue
      />
      <Form.Description text="Silence in the middle is kept. Writes a new file next to the original (suffix _trimmed)." />
    </Form>
  );
}
