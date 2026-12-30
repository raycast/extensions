import {
  closeMainWindow,
  getPreferenceValues,
  LaunchProps,
  LaunchType,
  List,
  open,
  popToRoot,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { CaptureMenu, SettingsError } from "./capture-menu";
import { validateAddresses } from "./mail";
import { deliveryFor } from "./request";
import { discard, readScreenshot, selectRegion } from "./screenshot";

export default function ScreenshotToDot({ launchType }: LaunchProps) {
  if (launchType !== LaunchType.UserInitiated) return null;
  const { from, to } = deliveryFor(getPreferenceValues<Preferences>());
  const error = validateAddresses(from, to);
  return error ? <SettingsError message={error} /> : <RegionPicker />;
}

function RegionPicker() {
  const [id, setId] = useState<string>();
  const started = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    async function pickRegion() {
      try {
        await closeMainWindow({ popToRootType: PopToRootType.Suspended });
        if (!mounted.current) return;
        const captured = await selectRegion();
        if (!mounted.current) {
          if (captured) await discard(captured);
          return;
        }
        if (!captured) {
          await popToRoot();
          return;
        }
        setId(captured);
      } catch {
        if (mounted.current) {
          await showHUD("Check Screen Recording access for Raycast.", { popToRootType: PopToRootType.Immediate });
        }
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

  useEffect(() => {
    if (!id) return;
    // The preview already lives in this suspended view. Relaunching the active command can fail.
    void open("raycast://").catch(() =>
      showHUD("Open Raycast to review your screenshot.", { popToRootType: PopToRootType.Suspended }),
    );
  }, [id]);

  if (!id) return <List isLoading searchBarPlaceholder="Select a screen region…" />;
  return <CaptureMenu screenshotId={id} read={() => readScreenshot(id)} />;
}
