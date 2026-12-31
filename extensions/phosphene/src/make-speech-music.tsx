import {
  Action,
  ActionPanel,
  Form,
  Icon,
  open,
  openExtensionPreferences,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { NotRunningView } from "./components/NotRunningView";
import {
  discoverStudio,
  PHOSPHENE_DOCS_URL,
  PhospheneLicenceRequiredError,
  PhospheneNotRunningError,
  queueMusicJob,
  queueSpeechJob,
  waitForJobCompletion,
} from "./lib/phosphene";
import { RenderJobsView } from "./render-jobs";

type AudioCreationMode = "speech" | "ace_music" | "yue2";

interface SpeechMusicFormValues {
  creationMode: AudioCreationMode;
  spokenText?: string;
  voice?: string;
  speed?: string;
  musicStyle?: string;
  musicTitle?: string;
  instrumental?: boolean;
  lyrics?: string;
  musicSeconds?: string;
  aceQuality?: "standard" | "best";
  seed: string;
  completionMode: "wait_finder" | "wait_play" | "queue_only";
}

export default function MakeSpeechMusicCommand() {
  const { push } = useNavigation();
  const [creationMode, setCreationMode] = useState<AudioCreationMode>("speech");
  const [instrumental, setInstrumental] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitNotRunningMsg, setSubmitNotRunningMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const {
    error: discoveryError,
    isLoading: isDiscovering,
    revalidate: revalidateStudio,
  } = usePromise(discoverStudio, [], {
    onError: async (err) => {
      if (!(err instanceof PhospheneNotRunningError)) {
        await showFailureToast(err, { title: "Could not connect to Phosphene" });
      }
    },
  });

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const notRunningMsg =
    submitNotRunningMsg ?? (discoveryError instanceof PhospheneNotRunningError ? discoveryError.message : null);

  if (notRunningMsg !== null) {
    return (
      <NotRunningView
        errorMessage={notRunningMsg}
        onRetry={async () => {
          await revalidateStudio();
          setSubmitNotRunningMsg(null);
        }}
      />
    );
  }

  async function handleSubmit(values: SpeechMusicFormValues) {
    const parsedSeed = values.seed.trim() ? Number(values.seed.trim()) : undefined;
    if (values.seed.trim() && (!Number.isInteger(parsedSeed) || (parsedSeed ?? 0) < 0)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid seed",
        message: "Enter a non-negative integer seed or leave blank for random.",
      });
      return;
    }

    if (values.creationMode === "speech") {
      if (!(values.spokenText || "").trim()) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Enter spoken text",
          message: "Type the line you want Qwen3-TTS to speak into a local WAV file.",
        });
        return;
      }
    } else {
      if (!(values.musicStyle || "").trim()) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Enter a music style description",
          message: "Describe the genre, instruments, tempo, and mood.",
        });
        return;
      }
    }

    setIsSubmitting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: values.creationMode === "speech" ? "Queuing local speech line..." : "Queuing local music track...",
    });

    try {
      const studio = await discoverStudio();
      let jobId = "";

      if (values.creationMode === "speech") {
        const parsedSpeed = values.speed ? Number(values.speed) : undefined;
        jobId = await queueSpeechJob(studio.url, {
          text: (values.spokenText || "").trim(),
          voice: values.voice,
          speed: parsedSpeed,
          seed: parsedSeed,
        });
      } else {
        jobId = await queueMusicJob(studio.url, {
          musicEngine: values.creationMode,
          style: (values.musicStyle || "").trim(),
          lyrics: values.lyrics,
          instrumental: Boolean(values.instrumental),
          seconds: Number(values.musicSeconds) || 60,
          quality: values.aceQuality || "standard",
          title: values.musicTitle,
          seed: parsedSeed,
        });
      }

      if (values.completionMode === "queue_only") {
        toast.style = Toast.Style.Success;
        toast.title = values.creationMode === "speech" ? "Speech queued in Phosphene" : "Track queued in Phosphene";
        toast.message = `Job ${jobId}`;
        push(<RenderJobsView highlightJobId={jobId} />);
        return;
      }

      toast.title =
        values.creationMode === "speech"
          ? "Synthesizing local speech WAV..."
          : "Generating offline song on Apple Silicon...";
      toast.message = `Job ${jobId}`;

      const { files } = await waitForJobCompletion(studio, jobId, {
        signal: controller.signal,
        timeoutMs: 30 * 60 * 1000,
        onProgress: (progressLine) => {
          toast.message = progressLine;
        },
      });

      toast.style = Toast.Style.Success;
      toast.title = "Offline audio render complete";
      toast.message = files[0] ? files[0].split("/").pop() : `Job ${jobId}`;

      if (files[0]) {
        if (values.completionMode === "wait_play") {
          await open(files[0]);
        } else {
          await showInFinder(files[0]);
        }
      }
      push(<RenderJobsView highlightJobId={jobId} />);
    } catch (err) {
      if (err instanceof PhospheneNotRunningError) {
        toast.hide();
        setSubmitNotRunningMsg(err.message);
      } else if (err instanceof PhospheneLicenceRequiredError) {
        toast.style = Toast.Style.Failure;
        toast.title = "Accept model license in Phosphene first";
        toast.message = err.message;
        toast.primaryAction = {
          title: "Open Phosphene Studio",
          onAction: () => {
            void open(err.studioUrl);
          },
        };
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Audio render failed";
        toast.message = err instanceof Error ? err.message : String(err);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting || isDiscovering}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={creationMode === "speech" ? "Generate Local Speech" : "Generate Local Music Track"}
            icon={creationMode === "speech" ? Icon.Microphone : Icon.Music}
            onSubmit={handleSubmit}
          />
          <Action
            title="View Render Jobs"
            icon={Icon.List}
            onAction={() => push(<RenderJobsView />)}
            shortcut={{ modifiers: ["cmd"], key: "j" }}
          />
          <Action.OpenInBrowser title="Open Agent Tools & API Guide" url={PHOSPHENE_DOCS_URL} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="creationMode"
        title="Audio Mode"
        value={creationMode}
        onChange={(v) => setCreationMode(v as AudioCreationMode)}
      >
        <Form.Dropdown.Item value="speech" title="Speech · Qwen3-TTS Spoken WAV Line (16 GB+ Macs)" />
        <Form.Dropdown.Item value="ace_music" title="Music · ACE Music V1.5 Track / Vocal Song (18 GB+ Macs)" />
        <Form.Dropdown.Item value="yue2" title="Music · YuE2 Full Vocal or Instrumental Song (16 GB+ Macs)" />
      </Form.Dropdown>

      {creationMode === "speech" ? (
        <>
          <Form.TextArea
            id="spokenText"
            title="Spoken Line"
            placeholder="Welcome aboard the night ferry. All renders stay right here on your Mac."
            enableMarkdown={false}
          />
          <Form.TextField
            id="voice"
            title="Voice Preset"
            defaultValue="ryan"
            placeholder="ryan (or any installed/trained voice ID in Phosphene)"
          />
          <Form.Dropdown id="speed" title="Speaking Speed" defaultValue="1.0">
            <Form.Dropdown.Item value="0.85" title="0.85x · Calm & Deliberate" />
            <Form.Dropdown.Item value="1.0" title="1.0x · Natural Pace" />
            <Form.Dropdown.Item value="1.15" title="1.15x · Crisp Narration" />
          </Form.Dropdown>
        </>
      ) : (
        <>
          <Form.TextArea
            id="musicStyle"
            title="Style, Instruments & Mood"
            placeholder="Warm analog synthwave with dusty tape drums, Rhodes electric piano, and nocturnal bassline at 98 BPM"
            enableMarkdown={false}
          />
          <Form.TextField id="musicTitle" title="Track Title (Optional)" placeholder="Harbor Lights" />
          <Form.Checkbox
            id="instrumental"
            title="Arrangement"
            label="Instrumental only (no vocals)"
            value={instrumental}
            onChange={setInstrumental}
          />
          {!instrumental && (
            <Form.TextArea
              id="lyrics"
              title="Lyrics (Optional)"
              placeholder={
                "[Verse 1]\nNeon reflections across the pier\n\n[Chorus]\nNo cloud above us, everything right here"
              }
              info="Leave empty for an instrumental track, or structure sections with [Verse] and [Chorus] tags."
              enableMarkdown={false}
            />
          )}
          <Form.Dropdown id="musicSeconds" title="Track Length" defaultValue="60">
            <Form.Dropdown.Item value="30" title="30 Seconds (Cue / Intro)" />
            <Form.Dropdown.Item value="60" title="60 Seconds" />
            <Form.Dropdown.Item value="90" title="90 Seconds" />
            <Form.Dropdown.Item value="120" title="120 Seconds (2 Minutes)" />
          </Form.Dropdown>
          {creationMode === "ace_music" && (
            <Form.Dropdown id="aceQuality" title="ACE Music Quality" defaultValue="standard">
              <Form.Dropdown.Item value="standard" title="Standard (Fast 4-bit MLX)" />
              <Form.Dropdown.Item value="best" title="Best (16-bit Precision)" />
            </Form.Dropdown>
          )}
        </>
      )}

      <Form.TextField id="seed" title="Seed (Optional)" placeholder="Leave blank for random seed" />

      <Form.Dropdown
        id="completionMode"
        title="When Submitted"
        defaultValue={creationMode === "speech" ? "wait_finder" : "queue_only"}
      >
        <Form.Dropdown.Item value="wait_finder" title="Wait for Render & Reveal Audio in Finder" />
        <Form.Dropdown.Item value="wait_play" title="Wait for Render & Play Audio" />
        <Form.Dropdown.Item value="queue_only" title="Queue in Background & Open Render Jobs" />
      </Form.Dropdown>
    </Form>
  );
}
