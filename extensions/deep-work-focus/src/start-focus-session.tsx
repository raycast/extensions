import { Detail, LocalStorage, environment, getApplications, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { loadCatalog } from "./lib/catalog.ts";
import { artFromPreferences, defaultConfig } from "./lib/defaults.ts";
import { formatFailureMessage, inspectSession, recoverSession, sendControl, startSession } from "./lib/ipc.ts";
import type { Plan } from "./lib/types.ts";
import { drainLocalEventsSilently, getExtensionPrefs, refreshMenuBar, showErrorToast } from "./ui/raycast.ts";
import { onboardingKey } from "./ui/Setup.tsx";
import { SessionForm, type SessionFormSubmitPayload } from "./ui/SessionForm.tsx";

export default function StartFocusSessionCommand() {
  const { data, isLoading, revalidate } = usePromise(async () => {
    await drainLocalEventsSilently();
    const [catalog, applications, completed] = await Promise.all([
      loadCatalog(environment.supportPath),
      getApplications(),
      LocalStorage.getItem<boolean>(onboardingKey).catch(() => false),
    ]);
    const snapshot = inspectSession(environment.supportPath);
    return { catalog, applications, snapshot, completed };
  });

  if (!data) return <Detail isLoading={isLoading} markdown={isLoading ? "" : "Could not load focus sessions."} />;

  const { catalog, applications, snapshot } = data;
  const activeState = snapshot.active ? snapshot.state : null;

  // Start while active opens Edit
  if (activeState) {
    const recoveryWarning = snapshot.needsRecovery
      ? "The background daemon heartbeat is stale (>10s). Wait a moment after wake or use Recover Daemon."
      : null;

    const handleEditSubmit = async ({ config, effective, art }: SessionFormSubmitPayload) => {
      if (snapshot.needsRecovery) {
        await showErrorToast("Daemon Stale", "Use Recover Daemon before editing this session.");
        return;
      }
      const plan: Plan = {
        config,
        effective,
        art,
      };
      const outcome = await sendControl(environment.supportPath, activeState.id, {
        op: "edit",
        plan,
        expectedRev: activeState.rev,
      });

      if (outcome.status === "acked") {
        if (outcome.ack.ok) {
          await drainLocalEventsSilently();
          await refreshMenuBar();
          if (outcome.ack.state.phase === "completed") {
            await showHUD("Focus session completed");
          } else {
            await showHUD(`Updated: ${outcome.ack.state.plan.config.goal}`);
          }
          await popToRoot();
          return;
        }
        await showErrorToast("Could Not Update Session", formatFailureMessage(outcome.ack.error));
        revalidate();
        return;
      }

      await showErrorToast("Uncertain Outcome", "Timed out waiting for daemon confirmation. Re-checking state.");
      revalidate();
    };

    const handleComplete = async () => {
      const outcome = await sendControl(environment.supportPath, activeState.id, { op: "complete" });
      if (outcome.status === "acked" && outcome.ack.ok) {
        await drainLocalEventsSilently();
        await refreshMenuBar();
        await showHUD("Focus session completed");
        await popToRoot();
        return;
      }
      await showErrorToast(
        "Could Not Complete Session",
        outcome.status === "acked" && !outcome.ack.ok
          ? formatFailureMessage(outcome.ack.error)
          : "Timed out waiting for daemon.",
      );
      revalidate();
    };

    const handleCancel = async () => {
      const outcome = await sendControl(environment.supportPath, activeState.id, { op: "cancel" });
      if (outcome.status === "acked" && outcome.ack.ok) {
        await drainLocalEventsSilently();
        await refreshMenuBar();
        await showHUD("Focus session canceled");
        await popToRoot();
        return;
      }
      await showErrorToast(
        "Could Not Cancel Session",
        outcome.status === "acked" && !outcome.ack.ok
          ? formatFailureMessage(outcome.ack.error)
          : "Timed out waiting for daemon.",
      );
      revalidate();
    };

    const handleRecover = async () => {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Recovering focus daemon..." });
      const res = await recoverSession(environment.supportPath, activeState.id);
      if (res.ok) {
        toast.style = Toast.Style.Success;
        toast.title = "Daemon recovered";
        await refreshMenuBar();
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Recovery failed";
        toast.message = res.message;
      }
      revalidate();
    };

    return (
      <SessionForm
        key={`edit-${activeState.id}-${activeState.rev}`}
        mode="edit"
        initialConfig={activeState.plan.config}
        categories={catalog.categories}
        presets={catalog.presets}
        applications={applications}
        initialArt={artFromPreferences(getExtensionPrefs(), activeState.plan.art)}
        catalogRev={catalog.rev}
        onCategoriesChanged={revalidate}
        isLoading={isLoading}
        submitTitle="Update Focus Session"
        recoveryWarning={recoveryWarning}
        onSubmit={handleEditSubmit}
        onCompleteSession={handleComplete}
        onCancelSession={handleCancel}
        onRecoverSession={handleRecover}
      />
    );
  }

  const handleStartSubmit = async ({ config, effective, art }: SessionFormSubmitPayload) => {
    const plan: Plan = {
      config,
      effective,
      art,
    };
    const outcome = await startSession(environment.supportPath, plan);
    if (outcome.status === "acked") {
      if (outcome.ack.ok) {
        await drainLocalEventsSilently();
        await refreshMenuBar();
        await showHUD(`Focus started: ${outcome.ack.state.plan.config.goal}`);
        await popToRoot();
        return;
      }
      await showErrorToast("Could Not Start Session", formatFailureMessage(outcome.ack.error));
      revalidate();
      return;
    }

    if (outcome.status === "spawn_error") {
      await showErrorToast("Failed to Launch Daemon", outcome.message);
      return;
    }

    await showErrorToast(
      "Uncertain Start Outcome",
      "Timed out waiting for daemon confirmation. Re-checking session state before retrying.",
    );
    revalidate();
  };

  return (
    <SessionForm
      key="start-idle"
      showSetup={!data.completed}
      mode="start"
      initialConfig={defaultConfig()}
      categories={catalog.categories}
      presets={catalog.presets}
      applications={applications}
      initialArt={artFromPreferences(getExtensionPrefs())}
      catalogRev={catalog.rev}
      onCategoriesChanged={revalidate}
      isLoading={isLoading}
      submitTitle="Start Focus Session"
      onSubmit={handleStartSubmit}
    />
  );
}
