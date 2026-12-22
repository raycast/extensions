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
  PHOSPHENE_BENCHMARKS_URL,
  PHOSPHENE_DOCS_URL,
  PhospheneLicenceRequiredError,
  PhospheneNotRunningError,
  queueVideoJob,
  waitForJobCompletion,
} from "./lib/phosphene";
import { RenderJobsView } from "./render-jobs";

interface MakeVideoFormValues {
  prompt: string;
  engine: "ltx" | "h3";
  startFrame: string[];
  quality: string;
  seconds: string;
  seed: string;
  completionMode: "queue_only" | "wait_finder" | "wait_open";
}

export default function MakeVideoCommand() {
  const { push } = useNavigation();
  const [engine, setEngine] = useState<"ltx" | "h3">("ltx");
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

  async function handleSubmit(values: MakeVideoFormValues) {
    const cleanPrompt = (values.prompt || "").trim();
    if (!cleanPrompt) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter a video prompt",
        message: "Describe the shot, camera motion, and Sound: cues to generate synchronized audio.",
      });
      return;
    }

    const parsedSeed = values.seed.trim() ? Number(values.seed.trim()) : undefined;
    if (values.seed.trim() && (!Number.isInteger(parsedSeed) || (parsedSeed ?? 0) < 0)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid seed",
        message: "Enter a non-negative integer seed or leave blank for random.",
      });
      return;
    }

    setIsSubmitting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Queuing offline video render...",
    });

    try {
      const studio = await discoverStudio();
      const startFramePath = values.startFrame && values.startFrame.length > 0 ? values.startFrame[0] : undefined;
      const jobId = await queueVideoJob(studio.url, {
        prompt: cleanPrompt,
        engine: values.engine,
        startFramePath,
        quality: values.quality,
        seconds: Number(values.seconds) || 5,
        seed: parsedSeed,
      });

      if (values.completionMode === "queue_only") {
        toast.style = Toast.Style.Success;
        toast.title = "Video queued in Phosphene";
        toast.message = `Job ${jobId} · Rendering offline with sound`;
        push(<RenderJobsView highlightJobId={jobId} />);
        return;
      }

      toast.title = "Rendering video + sound offline on Apple Silicon...";
      toast.message = `Job ${jobId}`;

      const { files } = await waitForJobCompletion(studio, jobId, {
        signal: controller.signal,
        timeoutMs: 60 * 60 * 1000,
        onProgress: (progressLine) => {
          toast.message = progressLine;
        },
      });

      toast.style = Toast.Style.Success;
      toast.title = "Offline video render complete";
      toast.message = files[0] ? files[0].split("/").pop() : `Job ${jobId}`;

      if (files[0]) {
        if (values.completionMode === "wait_open") {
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
        toast.title = "Could not queue video render";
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
          <Action.SubmitForm title="Queue Offline Video" icon={Icon.Video} onSubmit={handleSubmit} />
          <Action
            title="View Render Jobs"
            icon={Icon.List}
            onAction={() => push(<RenderJobsView />)}
            shortcut={{ modifiers: ["cmd"], key: "j" }}
          />
          <Action.OpenInBrowser title="Open Apple Silicon Benchmarks" url={PHOSPHENE_BENCHMARKS_URL} />
          <Action.OpenInBrowser title="Open Agent Tools & API Guide" url={PHOSPHENE_DOCS_URL} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="prompt"
        title="Scene & Sound Prompt"
        placeholder="A night ferry crosses a dark harbor in light rain, warm cabin windows reflecting on ripples. Sound: rain pattering on the steel deck and a distant low foghorn."
        info="Describe visual action, camera movement, and Sound: cues together. Both LTX-2.5 and Hailuo H3 generate synchronized audio."
        enableMarkdown={false}
      />

      <Form.Dropdown id="engine" title="Video Engine" value={engine} onChange={(v) => setEngine(v as "ltx" | "h3")}>
        <Form.Dropdown.Item value="ltx" title="LTX-2.5 · Open Weights Video + Sound (8 GB to 512 GB Macs)" />
        <Form.Dropdown.Item
          value="h3"
          title="MiniMax Hailuo H3 · Cinema Video + Dialogue + Sound (16 GB+, regional license)"
        />
      </Form.Dropdown>

      <Form.FilePicker
        id="startFrame"
        title="Start Frame (Optional)"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        canChooseFiles={true}
        info="Attach a still image for Image-to-Video (i2v), or leave empty for Text-to-Video (t2v)."
      />

      {engine === "ltx" ? (
        <>
          <Form.Dropdown id="quality" title="Quality Preset" defaultValue="default">
            <Form.Dropdown.Item value="default" title="Studio Default (Matched to This Mac's Unified Memory)" />
            <Form.Dropdown.Item value="quick" title="Quick Draft (640x384 · Fits 8 GB+ Macs)" />
            <Form.Dropdown.Item value="balanced" title="Balanced (768x448 · Fits 16 GB+ Macs)" />
            <Form.Dropdown.Item value="standard" title="Standard HD (1024x576 / 1280x704)" />
            <Form.Dropdown.Item value="high_720p" title="High 720p (24 GB+ Macs)" />
            <Form.Dropdown.Item value="high" title="High / Native 1080p (48 GB+ Macs)" />
          </Form.Dropdown>

          <Form.Dropdown id="seconds" title="Duration" defaultValue="5">
            <Form.Dropdown.Item value="3" title="3 Seconds (Fits 8 GB+ Macs)" />
            <Form.Dropdown.Item value="5" title="5 Seconds" />
            <Form.Dropdown.Item value="8" title="8 Seconds (16 GB+ Macs)" />
            <Form.Dropdown.Item value="10" title="10 Seconds (16 GB+ Macs)" />
            <Form.Dropdown.Item value="15" title="15 Seconds (16 GB+ Macs)" />
          </Form.Dropdown>
        </>
      ) : (
        <>
          <Form.Dropdown id="quality" title="Hailuo H3 Quality" defaultValue="draft">
            <Form.Dropdown.Item value="draft" title="Draft (Fastest Preview · 16 GB+ Macs)" />
            <Form.Dropdown.Item value="fast_hd" title="Fast HD (16 GB+ Macs)" />
            <Form.Dropdown.Item value="standard" title="Standard (16 GB+ Macs)" />
            <Form.Dropdown.Item value="high" title="High (16 GB+ Macs)" />
          </Form.Dropdown>

          <Form.Dropdown id="seconds" title="Hailuo H3 Length" defaultValue="5">
            <Form.Dropdown.Item value="3" title="3 Seconds" />
            <Form.Dropdown.Item value="5" title="5 Seconds" />
            <Form.Dropdown.Item value="10" title="10 Seconds" />
            <Form.Dropdown.Item value="15" title="15 Seconds (18 GB+ Macs)" />
          </Form.Dropdown>
        </>
      )}

      <Form.TextField id="seed" title="Seed (Optional)" placeholder="Leave blank for random seed" />

      <Form.Dropdown id="completionMode" title="When Submitted" defaultValue="queue_only">
        <Form.Dropdown.Item value="queue_only" title="Queue in Background & Open Render Jobs (Recommended)" />
        <Form.Dropdown.Item value="wait_finder" title="Wait for Render & Reveal MP4 in Finder" />
        <Form.Dropdown.Item value="wait_open" title="Wait for Render & Play MP4" />
      </Form.Dropdown>
    </Form>
  );
}
