import {
  closeMainWindow,
  Icon,
  LaunchProps,
  LaunchType,
  List,
  open,
  popToRoot,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { CaptureMenu, CaptureSettings, getCaptureSettings } from "./capture-menu";
import { ActionLibrary, loadActions } from "./request";
import { discard, readScreenshot, selectRegion } from "./screenshot";

export default function ScreenshotToMuse({ launchType }: LaunchProps) {
  if (launchType !== LaunchType.UserInitiated) return null;
  const settings = getCaptureSettings();
  if ("errorView" in settings) return settings.errorView;
  return <RegionPicker settings={settings} />;
}

function RegionPicker({ settings }: { settings: CaptureSettings }) {
  const [capture, setCapture] = useState<{ id: string; actions: Promise<ActionLibrary | null> } | null>();
  const started = useRef(false);
  const mounted = useRef(false);

  async function showRecovery(title: string, popToRootType: PopToRootType) {
    if (!mounted.current) return;
    try {
      await showHUD(title, { popToRootType });
    } catch {
      if (!mounted.current) return;
      try {
        await showToast({ style: Toast.Style.Failure, title });
        if (mounted.current && popToRootType === PopToRootType.Immediate) await popToRoot();
      } catch {
        // The preview or recovery instructions remain available when the user reopens Raycast.
      }
    }
  }

  useEffect(() => {
    mounted.current = true;
    async function pickRegion() {
      try {
        await closeMainWindow({ popToRootType: PopToRootType.Suspended });
        if (!mounted.current) return;
        // Read local actions while the user is drawing the region.
        const actions = loadActions().catch(() => null);
        const captured = await selectRegion();
        if (!mounted.current) {
          if (captured) await discard(captured);
          return;
        }
        if (!captured) {
          await popToRoot().catch(() => {
            if (mounted.current) setCapture(null);
          });
          return;
        }
        setCapture({ id: captured, actions });
      } catch {
        if (!mounted.current) return;
        setCapture(null);
        await showRecovery("Check Screen Recording access for Raycast.", PopToRootType.Immediate);
      }
    }
    if (!started.current) {
      started.current = true;
      void pickRegion();
    }
    return () => {
      mounted.current = false;
    };
  }, []);

  // The preview owns cleanup before opening Raycast can dismiss the command.
  useEffect(() => {
    if (!capture) return;
    void open("raycast://").catch(() =>
      showRecovery("Open Raycast to review your screenshot.", PopToRootType.Suspended),
    );
  }, [capture]);

  if (capture === null)
    return (
      <List searchBarPlaceholder="Press Esc to go back">
        <List.EmptyView
          icon={Icon.Camera}
          title="The screenshot is unavailable."
          description="Check Screen Recording access for Raycast, then run Screenshot to Muse again."
        />
      </List>
    );
  if (!capture) return <List isLoading searchBarPlaceholder="Select a screen region…" />;
  return (
    <CaptureMenu
      settings={settings}
      screenshotId={capture.id}
      read={() => readScreenshot(capture.id)}
      initialActions={capture.actions}
    />
  );
}
