import { confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { modelId, validateConfig, type ChatConfig } from "../lib/model";
import { testModelConnection } from "../lib/model-connection";

export function useConnectionTest() {
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  return async (profile: ChatConfig) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    let toast: Toast | undefined;
    try {
      validateConfig(profile);
      const target = `${modelId(profile)} · ${new URL(profile.endpoint).host}`;
      if (
        !(await confirmAlert({
          title: "Test Model Connection?",
          message: `${target}\nSend one short test prompt. Your provider may charge for this request. No conversation or selected text is sent.`,
          primaryAction: { title: "Send Test" },
        })) ||
        controller.signal.aborted
      )
        return;
      toast = await showToast(
        Toast.Style.Animated,
        "Testing model connection…",
        target,
      );
      const elapsed = await testModelConnection(profile, controller.signal);
      toast.style = Toast.Style.Success;
      toast.title = "Model replied successfully";
      toast.message = `${target} · ${(elapsed / 1000).toFixed(1)} s`;
    } catch (error) {
      await toast?.hide();
      if (!controller.signal.aborted)
        await showFailureToast(error, {
          title: "Model connection test failed",
        });
    } finally {
      active.current = null;
    }
  };
}
