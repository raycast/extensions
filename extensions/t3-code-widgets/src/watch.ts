import type { Peer } from "./connection";
import { Device, Machine, Project, Provider, Resources, Source, Thread, threadActivity } from "./model";
import { Rpc, Session } from "./rpc";

export type View = "threads" | "providers" | "environments" | "overview";
export type ShellEvent =
  | {
      kind: "snapshot";
      snapshot: { threads: Thread[]; projects?: Project[] };
      resolvedRepositoryIdentityRoots?: string[];
    }
  | { kind: "project.updated"; project: Project }
  | { kind: "project.removed"; projectId: string }
  | { kind: "thread.updated"; location: string; thread: Thread }
  | { kind: "thread.patched"; location: string; threadId: string; patch: Partial<Thread> }
  | { kind: "thread.removed"; threadId: string };

type ConfigEvent =
  | {
      type: "snapshot";
      config: {
        environment?: { platform?: { machine?: Device } };
        settings?: { environmentIcon?: Device | null };
        providers: Provider[];
        usageLimitSources?: Source[];
      };
    }
  | { type: "settingsUpdated"; payload: { settings: { environmentIcon?: Device | null } } }
  | { type: "settingsPatched"; payload: { set: { environmentIcon?: Device | null }; reset?: string[] } }
  | { type: "providerStatuses"; payload: { providers: Provider[] } }
  | { type: "usageLimitSourcesUpdated"; payload: { sources: Source[] } }
  | { type: "hostPressureUpdated"; payload: Record<string, unknown> };

export function applyShell(threads: Map<string, Thread>, event: ShellEvent) {
  switch (event.kind) {
    case "snapshot":
      // T3 also sends project-only metadata snapshots with no thread rows.
      if (event.resolvedRepositoryIdentityRoots && !event.snapshot.threads.length) return false;
      threads.clear();
      for (const t of event.snapshot.threads) threads.set(t.id, t);
      break;
    case "thread.updated":
      if (event.location === "active") threads.set(event.thread.id, event.thread);
      else threads.delete(event.thread.id);
      break;
    case "thread.patched": {
      const prior = threads.get(event.threadId);
      if (event.location !== "active") threads.delete(event.threadId);
      else if (prior) threads.set(event.threadId, { ...prior, ...event.patch });
      break;
    }
    case "thread.removed":
      threads.delete(event.threadId);
      break;
    default:
      return false;
  }
  return true;
}

export function applyProjects(projects: Map<string, Project>, event: ShellEvent) {
  switch (event.kind) {
    case "snapshot":
      if (!event.snapshot.projects) return false;
      if (!event.resolvedRepositoryIdentityRoots) projects.clear();
      for (const p of event.snapshot.projects) projects.set(p.id, p);
      return true;
    case "project.updated":
      projects.set(event.project.id, event.project);
      return true;
    case "project.removed":
      return projects.delete(event.projectId);
    default:
      return false;
  }
}

// The first resource request publishes its key even on failure. A missing
// key means the request is still in flight.
export function hasInitialReadings(view: View, machine: Machine) {
  if (!machine.device || !machine.threads) return false;
  if ((view === "providers" || view === "overview") && !machine.providers) return false;
  return (view !== "environments" && view !== "overview") || "resources" in machine;
}

export function watch(
  session: Session,
  view: View,
  update: (patch: Partial<Machine>) => void,
  offline: (unauthorized: boolean) => void,
  onLinks?: (links?: Peer[]) => void,
) {
  const timers: NodeJS.Timeout[] = [];
  const monitor = view === "environments" || view === "overview";
  const usage = view === "providers" || view === "overview";
  let hardware: Device = "server";
  let stopped = false;
  const threads = new Map<string, Thread>();
  const projects = new Map<string, Project>();
  const favicons = new Map<string, string>();
  const requested = new Map<string, string>();
  // Share unchanged copies between updates instead of cloning both maps on every event.
  let projectsView: ReadonlyMap<string, Project> | undefined;
  let faviconsView: ReadonlyMap<string, string> | undefined;
  const projectsSnapshot = () => (projectsView ??= new Map(projects));
  const faviconsSnapshot = () => (faviconsView ??= new Map(favicons));
  function publish(patch: Partial<Machine>) {
    if (!stopped) update({ online: true, connected: true, ...patch });
  }

  // Let each T3 server discover its own icons, including files on linked machines.
  function loadFavicon(client: Rpc, project: Project) {
    const { id, workspaceRoot: cwd, faviconPath } = project;
    const key = JSON.stringify([cwd, faviconPath]);
    if (requested.get(id) === key) return;
    requested.set(id, key);
    if (favicons.delete(id)) faviconsView = undefined;
    client
      .request<{ relativeUrl: string }>("assets.createUrl", {
        resource: { _tag: "project-favicon", cwd, path: faviconPath ?? undefined },
      })
      .then(({ relativeUrl }) => {
        if (stopped || requested.get(id) !== key || relativeUrl.endsWith("/project-favicon-missing")) return;
        const url = new URL(relativeUrl, session.origin);
        if (url.origin !== session.origin || !url.pathname.startsWith("/api/assets/")) return;
        favicons.set(id, url.href);
        faviconsView = undefined;
        publish({ favicons: faviconsSnapshot() });
      })
      .catch(() => {
        // The project monogram remains available when the asset service is offline.
      });
  }

  const rpc = new Rpc(
    session,
    (client) => {
      client.subscribe<ShellEvent>(
        "orchestration.subscribeShell",
        { omitIdleSubagents: true, omitOlderSettled: true },
        (event) => {
          const changed = applyShell(threads, event);
          const projectChange = view === "threads" && applyProjects(projects, event);
          if (!changed && !projectChange) return;
          if (projectChange) projectsView = undefined;
          const list = [...threads.values()];
          if (view !== "threads") return publish({ threads: list });
          for (const { thread } of threadActivity(list)) {
            const project = thread.projectId && projects.get(thread.projectId);
            if (project && !project.projectIcon) loadFavicon(client, project);
          }
          publish({ threads: list, projects: projectsSnapshot(), favicons: faviconsSnapshot() });
        },
      );
      client.subscribe<ConfigEvent>(
        "subscribeServerConfig",
        {
          omitKeybindings: true,
          workspaceSnapshotsOnDemand: true,
          providerCatalogsOnDemand: true,
          usageLimitSources: usage,
          hostPressure: monitor,
        },
        (event) => {
          switch (event.type) {
            case "snapshot":
              hardware = event.config.environment?.platform?.machine ?? "server";
              publish({
                device: event.config.settings?.environmentIcon ?? hardware,
                ...(view !== "environments" && { providers: event.config.providers }),
                ...(usage && { sources: event.config.usageLimitSources ?? [] }),
              });
              break;
            case "settingsUpdated":
              publish({ device: event.payload.settings.environmentIcon ?? hardware });
              break;
            case "settingsPatched":
              if ("environmentIcon" in event.payload.set || event.payload.reset?.includes("environmentIcon"))
                publish({ device: event.payload.set.environmentIcon ?? hardware });
              break;
            case "providerStatuses":
              if (view !== "environments") publish({ providers: event.payload.providers });
              break;
            case "usageLimitSourcesUpdated":
              if (usage) publish({ sources: event.payload.sources });
              break;
            case "hostPressureUpdated":
              publish({ severe: Object.values(event.payload).includes("severe") });
              break;
          }
        },
      );
      if (monitor) {
        const sample = () =>
          client.request<Resources>("server.getHostResources", {}, 4500).then(
            (resources) => publish({ resources }),
            () => publish({ resources: undefined }),
          );
        void sample();
        timers.push(setInterval(sample, 5000));
      }
      if (onLinks) {
        const discover = () =>
          client.request<{ links: Peer[] }>(monitor ? "peerLinks.list" : "peerLinks.names").then(
            ({ links }) => {
              if (!stopped) onLinks(links);
            },
            () => {
              if (!stopped) onLinks();
            },
          );
        void discover();
        timers.push(setInterval(discover, 30000));
      }
    },
    (unauthorized) => {
      timers.forEach(clearInterval);
      if (!stopped) offline(unauthorized);
      stopped = true;
    },
  );
  return () => {
    stopped = true;
    timers.forEach(clearInterval);
    rpc.close();
  };
}
