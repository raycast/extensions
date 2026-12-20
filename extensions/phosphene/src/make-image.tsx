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
  queueImageJob,
  waitForJobCompletion,
} from "./lib/phosphene";
import { RenderJobsView } from "./render-jobs";

interface MakeImageFormValues {
  prompt: string;
  engine: string;
  aspect: string;
  count: string;
  draft: boolean;
  magicPrompt: boolean;
  referenceFiles: string[];
  seed: string;
  completionMode: "wait_finder" | "wait_quicklook" | "queue_only";
}

export default function MakeImageCommand() {
  const { push } = useNavigation();
  const [engine, setEngine] = useState<string>("ideogram46");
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

  const isIdeogram46 = engine.startsWith("ideogram46");

  async function handleSubmit(values: MakeImageFormValues) {
    const cleanPrompt = (values.prompt || "").trim();
    if (!cleanPrompt) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter an image prompt",
        message: "Describe the picture or typography you want Phosphene to render offline.",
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
      title: "Connecting to local Phosphene Studio...",
    });

    try {
      const studio = await discoverStudio();
      const sizeTier =
        values.engine === "ideogram46_high"
          ? "high"
          : values.engine === "ideogram46_ultra"
            ? "ultra"
            : values.engine === "ideogram46"
              ? "standard"
              : undefined;

      toast.title = "Queuing offline image render...";
      const jobId = await queueImageJob(studio.url, {
        prompt: cleanPrompt,
        engine: values.engine,
        aspect: values.aspect,
        count: Number(values.count) || 1,
        size: sizeTier,
        referenceFiles: values.referenceFiles,
        draft: isIdeogram46 ? values.draft : false,
        magicPrompt: isIdeogram46 ? values.magicPrompt : undefined,
        seed: parsedSeed,
      });

      if (values.completionMode === "queue_only") {
        toast.style = Toast.Style.Success;
        toast.title = "Image queued in Phosphene";
        toast.message = `Job ${jobId}`;
        push(<RenderJobsView highlightJobId={jobId} />);
        return;
      }

      toast.title = "Rendering image offline on Apple Silicon...";
      toast.message = `Job ${jobId}`;

      const { files } = await waitForJobCompletion(studio, jobId, {
        signal: controller.signal,
        onProgress: (progressLine) => {
          toast.message = progressLine;
        },
      });

      toast.style = Toast.Style.Success;
      toast.title = "Offline image render complete";
      toast.message = files[0] ? files[0].split("/").pop() : `Job ${jobId}`;

      if (files[0]) {
        if (values.completionMode === "wait_quicklook") {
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
        toast.title = "Model license acceptance needed";
        toast.message = err.message;
        toast.primaryAction = {
          title: "Open Phosphene Studio",
          onAction: () => {
            void open(err.studioUrl);
          },
        };
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Image render failed";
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
          <Action.SubmitForm title="Generate Offline Image" icon={Icon.Image} onSubmit={handleSubmit} />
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
      <Form.TextArea
        id="prompt"
        title="Prompt"
        placeholder='Describe your still image. Put exact words in quotes for typography, e.g. A vintage Swiss railway poster with the headline "ALPINE EXPRESS" at top.'
        enableMarkdown={false}
      />

      <Form.Dropdown id="engine" title="Image Model" value={engine} onChange={setEngine}>
        <Form.Dropdown.Section title="Ideogram 4.6 Dev (Typography & Photo Editing)">
          <Form.Dropdown.Item value="ideogram46" title="Ideogram 4.6 Dev · Standard 1 MP (8 GB+ Mac)" />
          <Form.Dropdown.Item value="ideogram46_high" title="Ideogram 4.6 Dev · High 2 MP (16 GB+ Mac)" />
          <Form.Dropdown.Item value="ideogram46_ultra" title="Ideogram 4.6 Dev · Ultra 4K (24 GB+ Mac)" />
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Ming-Image 0.2 Design (Transparent RGBA & Graphics)">
          <Form.Dropdown.Item
            value="ming_standard_inline"
            title="Ming-Image 0.2 Design · Standard 1 MP / RGBA (16 GB+ Mac)"
          />
          <Form.Dropdown.Item value="ming_high_inline" title="Ming-Image 0.2 Design · High 4 MP / RGBA (24 GB+ Mac)" />
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="P-H3-Image (MiniMax H3 Typography & Design)">
          <Form.Dropdown.Item
            value="ph3image_standard_inline"
            title="P-H3-Image · Standard 1.5 MP (32 GB+ Mac, Full H3 Pack)"
          />
          <Form.Dropdown.Item value="ph3image_inline" title="P-H3-Image · High Resolution (32 GB+ Mac, Full H3 Pack)" />
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="FLUX Local Models">
          <Form.Dropdown.Item value="flux3" title="FLUX 3 Klein · Fast Photorealistic (16 GB+ Mac)" />
          <Form.Dropdown.Item value="flux2_klein_inline" title="FLUX.2 [klein] · Quick Starter Model" />
          <Form.Dropdown.Item value="auto" title="Auto (Use Phosphene Studio Settings Default)" />
        </Form.Dropdown.Section>
      </Form.Dropdown>

      <Form.Dropdown id="aspect" title="Aspect Ratio" defaultValue="16:9">
        <Form.Dropdown.Item value="16:9" title="16:9 · Widescreen Landscape" />
        <Form.Dropdown.Item value="1:1" title="1:1 · Square" />
        <Form.Dropdown.Item value="3:4" title="3:4 · Poster Portrait" />
        <Form.Dropdown.Item value="4:3" title="4:3 · Classic Landscape" />
        <Form.Dropdown.Item value="9:16" title="9:16 · Vertical Reel / Mobile" />
        <Form.Dropdown.Item value="21:9" title="21:9 · Cinema Ultrawide" />
      </Form.Dropdown>

      <Form.Dropdown id="count" title="Number of Images" defaultValue="1">
        <Form.Dropdown.Item value="1" title="1 Image" />
        <Form.Dropdown.Item value="2" title="2 Images" />
        <Form.Dropdown.Item value="4" title="4 Images" />
      </Form.Dropdown>

      {isIdeogram46 && (
        <>
          <Form.Checkbox
            id="draft"
            title="Ideogram 4.6 Speed"
            label="Quick Draft (8 steps instead of 12)"
            defaultValue={false}
          />
          <Form.Checkbox
            id="magicPrompt"
            title="Local Magic Prompt"
            label="Expand prompt locally with Qwen3-VL before rendering"
            defaultValue={false}
          />
        </>
      )}

      <Form.FilePicker
        id="referenceFiles"
        title="Reference Images (Optional)"
        allowMultipleSelection={true}
        canChooseDirectories={false}
        canChooseFiles={true}
        info="Optional 1 to 4 local reference images for targeted edits or style guidance."
      />

      <Form.TextField id="seed" title="Seed (Optional)" placeholder="Leave blank for random seed" />

      <Form.Dropdown id="completionMode" title="When Submitted" defaultValue="wait_finder">
        <Form.Dropdown.Item value="wait_finder" title="Wait for Render & Reveal in Finder" />
        <Form.Dropdown.Item value="wait_quicklook" title="Wait for Render & Open File (Preview / Quick Look)" />
        <Form.Dropdown.Item value="queue_only" title="Queue in Background & Open Render Jobs" />
      </Form.Dropdown>
    </Form>
  );
}
