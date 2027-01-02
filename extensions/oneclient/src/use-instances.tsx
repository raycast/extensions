import { Action, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { LaunchAs } from "./accounts";
import { Game, getRunning, getStages, stop } from "./games";
import { getInstances, Instance } from "./instances";
import { cancelLaunch, launch } from "./launch";
import { Account } from "./redact";

export type State =
  "Running" | "Stopped" | "Starting" | "Canceling" | "Stopping" | "Downloading" | "Repairing" | "Unknown";

async function getStatus() {
  const [instances, games, stages] = await Promise.all([
    getInstances(),
    getRunning().catch(() => undefined),
    getStages().catch(() => new Map<number, string>()),
  ]);
  return instances.map((instance) => ({
    instance,
    game: games?.find((g) => g.id === instance.id),
    stage: stages.get(instance.id),
    known: !!games,
  }));
}

type Status = Awaited<ReturnType<typeof getStatus>>[number];

function stateOf({ instance, game, stage, known }: Status): State {
  if (game) return game.unknown ? "Unknown" : "Running";
  if (stage) return "Starting";
  if (!known) return "Unknown";
  return ({ 1: "Downloading", 2: "Repairing" } as const)[instance.stage] ?? "Stopped";
}

export function useInstances(onData?: (all: Status[]) => void) {
  const [busy, setBusy] = useState<Record<number, State | undefined>>({});
  const [status, setStatus] = useState<Record<number, string>>({});
  const launches = useRef(new Map<number, AbortController>());
  const working = useRef(new Set<number>());

  const run = async (instance: Instance, state: State, work: () => Promise<void>) => {
    if (working.current.has(instance.id)) return;
    working.current.add(instance.id);
    setBusy((all) => ({ ...all, [instance.id]: state }));
    try {
      await work();
    } finally {
      working.current.delete(instance.id);
      setBusy((all) => ({ ...all, [instance.id]: undefined }));
      revalidate();
    }
  };
  const begin = (instance: Instance, account?: Account) =>
    run(instance, "Starting", async () => {
      const controller = new AbortController();
      launches.current.set(instance.id, controller);
      const onStatus = (text: string) => setStatus((all) => ({ ...all, [instance.id]: text }));
      onStatus("Starting");
      await launch(instance, { account, onStatus, signal: controller.signal });
      launches.current.delete(instance.id);
    });
  const cancel = (instance: Instance) => {
    const own = launches.current.get(instance.id);
    if (!own) return void run(instance, "Canceling", () => cancelLaunch(instance));
    setBusy((all) => ({ ...all, [instance.id]: "Canceling" }));
    own.abort();
  };
  const end = (instance: Instance, game: Game) => run(instance, "Stopping", () => stop(game));

  const { data, error, isLoading, revalidate } = usePromise(getStatus, [], { onError: () => {}, onData });

  const elsewhere = !!data?.some((s) => s.stage && !busy[s.instance.id]);
  useEffect(() => {
    if (!elsewhere) return;
    const timer = setInterval(revalidate, 2000);
    return () => clearInterval(timer);
  }, [elsewhere, revalidate]);

  const all = data?.map((found) => {
    const { instance, game, stage } = found;
    const own = busy[instance.id];
    const state = own ?? stateOf(found);
    const step = state === "Starting" && ((own && status[instance.id]) || stage);
    return {
      ...found,
      state,
      busy: !!own,
      label: state === "Unknown" ? "May be running" : step || state,
      canAct: state === "Stopped" || state === "Starting" || (state === "Running" && !!game),
    };
  });
  return { data: all, error, isLoading, revalidate, begin, cancel, end };
}

type Instances = ReturnType<typeof useInstances>;

interface MainActionsProps extends Pick<Instances, "begin" | "cancel" | "end"> {
  status: NonNullable<Instances["data"]>[number];
}

export function MainActions({ status: { instance, game, state }, begin, cancel, end }: MainActionsProps) {
  return (
    <>
      {game && state === "Running" && (
        <Action
          title="Stop Instance"
          icon={Icon.Stop}
          style={Action.Style.Destructive}
          onAction={() => end(instance, game)}
        />
      )}
      {state === "Starting" && (
        <Action
          title="Cancel Launch"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          onAction={() => cancel(instance)}
        />
      )}
      {state === "Stopped" && (
        <>
          <Action title="Launch Instance" icon={Icon.Play} onAction={() => begin(instance)} />
          <LaunchAs onLaunch={(account) => begin(instance, account)} />
        </>
      )}
    </>
  );
}
