import { withDraftLock } from "./draft-lock.js";
import { subscribeHub } from "./feed.js";
import { environment, getPreferenceValues, LocalStorage, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { randomUUID } from "node:crypto";
import type { ClientSnapshot as Snapshot } from "./core.js";
import type { Session } from "./protocol.js";
import { Hub, HubError } from "./core.js";
import type { Connection } from "./core.js";

import { loadConnection, onConnectionChange, profiles, type BridgeProfile } from "./connections.js";
import { discoverBridges, portRange } from "./discovery.js";
import { retainImage } from "./images.js";
export { recentKey } from "./connections.js";

export const draftKey = (bindingId: string, identity?: string) => `draft:${identity ?? "unconfigured"}:${bindingId}`;
export const errorText = (error: unknown) =>
  error instanceof HubError
    ? error.message
    : "Cannot reach the Bridge. Check the server or forwarded port, then reconnect. Your draft stays on this Mac.";

export function useHub(bindingId?: string, selectedProfileId?: string, expectedConnectionKey?: string) {
  const stop = useRef<() => void>(() => undefined);
  const [selected, setSelected] = useState<Awaited<ReturnType<typeof loadConnection>>>();
  const [invalidTarget, setInvalidTarget] = useState<"changed" | "missing">();
  const [connectionKey, setConnectionKey] = useState<string>();
  const [profileName, setProfileName] = useState("Bridge");
  const [address, setAddress] = useState<string>();
  const [profileId, setProfileId] = useState("default");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [connection, setConnection] = useState<Connection>("connecting");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const hub = useRef<Hub | undefined>(undefined);
  const refreshRef = useRef<(through?: number) => Promise<void>>(async () => undefined);
  const [attempt, setAttempt] = useState(0);
  const { configPath, portStart, portEnd } = getPreferenceValues<Preferences>();

  const reconnect = useCallback(() => {
    stop.current();
    hub.current = undefined;
    setConnection("connecting");
    setSnapshot(undefined);
    setInvalidTarget(undefined);
    setConnectionKey(undefined);
    setSelected(undefined);
    setAttempt((value) => value + 1);
  }, []);
  useEffect(() => onConnectionChange(reconnect), [reconnect]);

  useEffect(() => {
    const controller = new AbortController();
    let lease: ReturnType<typeof subscribeHub> | undefined;
    const cleanup = () => {
      controller.abort();
      lease?.release();
      if (hub.current === lease?.client) hub.current = undefined;
    };
    stop.current = cleanup;
    setLoading(true);
    setSnapshot(undefined);
    setInvalidTarget(undefined);
    setSessions([]);
    setConnectionKey(undefined);
    setAddress(undefined);
    setSelected(undefined);
    setConnection("connecting");
    setError(undefined);
    async function start() {
      try {
        const loaded = await loadConnection(LocalStorage, configPath, selectedProfileId, portRange(portStart, portEnd));
        if (controller.signal.aborted) return;
        const { config, profile, connectionKey: key } = loaded;
        if (expectedConnectionKey && key !== expectedConnectionKey) {
          setInvalidTarget("changed");
          setError("Bridge identity changed. Open All Sessions to choose a connection; your original draft is kept.");
          setConnection("offline");
          return;
        }
        setSelected(loaded);
        setConnectionKey(key);
        setProfileName(profile.name);
        setProfileId(profile.id);
        setAddress(config.url);
        lease = subscribeHub(
          key,
          config.url,
          () => new Hub(config),
          bindingId,
          (state) => {
            if (controller.signal.aborted) return;
            setError(state.error ? errorText(state.error) : undefined);
            setLoading(state.loading);
            setConnection(state.connection);
            if (state.snapshot) setSnapshot(state.snapshot);
            if (bindingId && state.error instanceof HubError && [404, 409].includes(state.error.status)) {
              // Only a fresh authoritative list proves absence. Transient failures
              // leave both Recent and the editable draft intact.
              void lease?.client
                .sessions()
                .then(({ sessions }) => {
                  if (!controller.signal.aborted && !sessions.some((s) => s.id === bindingId && !s.revoked))
                    setInvalidTarget("missing");
                })
                .catch(() => {});
            }
            if (state.sessions) setSessions(state.sessions);
          },
        );
        hub.current = lease.client;
        refreshRef.current = lease.refresh;
        await lease.ready;
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(errorText(cause));
          setConnection("offline");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void start();
    return cleanup;
  }, [bindingId, selectedProfileId, expectedConnectionKey, configPath, portStart, portEnd, attempt]);

  const refresh = useCallback(async (through?: number) => {
    await refreshRef.current(through);
  }, []);
  return {
    sessions,
    invalidTarget,
    snapshot,
    connection,
    loading,
    error,
    hub,
    refresh,
    reconnect,
    connectionKey,
    profileName,
    profileId,
    address,
    selected,
  };
}

export type BridgeFeed = {
  profile: BridgeProfile;
  connectionKey?: string;
  address?: string;
  sessions: Session[];
  connection: Connection;
  loading: boolean;
  error?: string;
};

export function useBridges() {
  const [bridges, setBridges] = useState<BridgeFeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [savedCount, setSavedCount] = useState(0);
  const [defaultUnavailable, setDefaultUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const stop = useRef<() => void>(() => undefined);
  const reconnect = useCallback(() => {
    stop.current();
    setAttempt((value) => value + 1);
  }, []);
  const { configPath, portStart, portEnd } = getPreferenceValues<Preferences>();
  useEffect(() => onConnectionChange(reconnect), [reconnect]);
  useEffect(() => {
    const controller = new AbortController();
    const releases = new Set<() => void>();
    let discovery: ReturnType<typeof discoverBridges> | undefined;
    const cleanup = () => {
      controller.abort();
      releases.forEach((release) => release());
    };
    stop.current = cleanup;
    setBridges([]);
    setLoading(true);
    setError(undefined);
    setDefaultUnavailable(false);
    const update = (id: string, change: Partial<BridgeFeed>) => {
      if (!controller.signal.aborted)
        setBridges((current) =>
          current.map((bridge) => (bridge.profile.id === id ? { ...bridge, ...change } : bridge)),
        );
    };
    async function start(profile: BridgeProfile, saved: BridgeProfile[]) {
      let configured = false;
      try {
        const ports = portRange(portStart, portEnd);
        const loaded = await loadConnection(LocalStorage, configPath, profile.id, ports, {
          saved,
          signal: controller.signal,
          discover: () => (discovery ??= discoverBridges(ports, controller.signal)),
        });
        if (controller.signal.aborted) return;
        configured = true;
        const { config, connectionKey } = loaded;
        const lease = subscribeHub(
          connectionKey,
          config.url,
          () => new Hub(config),
          undefined,
          (state) => {
            update(profile.id, {
              connectionKey,
              address: config.url,
              connection: state.connection,
              sessions: state.sessions ?? [],
              loading: state.loading,
              error: state.error ? errorText(state.error) : undefined,
            });
          },
        );
        releases.add(lease.release);
        await lease.ready;
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (profile.id === "default" && !configured) {
          setDefaultUnavailable(true);
          setBridges((current) => current.filter((bridge) => bridge.profile.id !== "default"));
        } else update(profile.id, { connection: "offline", error: errorText(cause), loading: false });
      }
    }
    void (async () => {
      try {
        const saved = await profiles(LocalStorage);
        if (controller.signal.aborted) return;
        setSavedCount(saved.length);
        const entries = [
          ...saved,
          { id: "default", name: "Default bridge", configPath: configPath?.trim() || "~/.argo/client.json" },
        ];
        setBridges(entries.map((profile) => ({ profile, sessions: [], connection: "connecting", loading: true })));
        await Promise.all(entries.map((entry) => start(entry, saved)));
      } catch {
        if (!controller.signal.aborted)
          setError("Could not read saved bridges. Open Connection Setup to repair saved references.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return cleanup;
  }, [configPath, portStart, portEnd, attempt]);
  return { bridges, loading, error, savedCount, defaultUnavailable, reconnect };
}

export function useDraft(bindingId: string, identity?: string) {
  const [text, setText] = useState("");
  const [loadedKey, setLoadedKey] = useState<string>();
  const [imageId, setImageId] = useState<string>();
  type Attempt = {
    id: string;
    text: string;
    generation: string;
    imageId?: string;
    imageFingerprint?: string;
    revision?: string;
  };
  const key = draftKey(bindingId, identity);
  const ready = loadedKey === key;
  const holder = useRef<
    | {
        key: string;
        writes: Promise<unknown>;
        text: string;
        image?: string;
        pending?: Attempt;
        revision?: string;
        edits: number;
        error?: string;
      }
    | undefined
  >(undefined);
  if (!holder.current || holder.current.key !== key)
    holder.current = { key, writes: Promise.resolve(), text: "", edits: 0 };
  const state = holder.current;
  const [issue, setIssue] = useState<string>();
  const [uncertain, setUncertain] = useState<Attempt>();
  const serialize = <T>(action: () => Promise<T>) => {
    const write = state.writes.then(() => withDraftLock(environment.supportPath, key, action));
    state.writes = write.catch(() => undefined);
    return write;
  };
  const verifyRevision = async () => {
    if ((await LocalStorage.getItem<string>(key + ":revision")) !== state.revision)
      throw new Error("This draft changed in another view. Reopen the session to load the latest draft.");
  };
  const advance = async () => {
    const revision = randomUUID();
    await LocalStorage.setItem(key + ":revision", revision);
    state.revision = revision;
  };
  useEffect(() => {
    let active = true;
    setLoadedKey(undefined);
    setText("");
    setImageId(undefined);
    setIssue(undefined);
    setUncertain(undefined);
    if (!identity) return;
    void serialize(() =>
      Promise.all([
        LocalStorage.getItem<string>(key),
        LocalStorage.getItem<string>(key + ":pending"),
        LocalStorage.getItem<string>(key + ":image"),
        LocalStorage.getItem<string>(key + ":revision"),
      ]),
    )
      .then(([value, raw, savedImage, revision]) => {
        const saved = raw === undefined ? undefined : JSON.parse(raw);
        if (
          raw !== undefined &&
          (!saved ||
            typeof saved !== "object" ||
            Array.isArray(saved) ||
            typeof saved.id !== "string" ||
            !/^[\w:.-]{1,200}$/.test(saved.id) ||
            (saved.revision !== undefined && typeof saved.revision !== "string") ||
            typeof saved.generation !== "string" ||
            !/^[\w:.-]{1,200}$/.test(saved.generation) ||
            typeof saved.text !== "string" ||
            !saved.text.trim() ||
            saved.text.length > 100_000 ||
            (saved.imageId !== undefined &&
              (typeof saved.imageId !== "string" ||
                !/^[a-f0-9-]{36}$/.test(saved.imageId) ||
                typeof saved.imageFingerprint !== "string" ||
                saved.imageFingerprint.length > 1000)))
        )
          throw new Error("Invalid pending message");
        const restoredImage = savedImage ?? saved?.imageId;
        if (restoredImage !== undefined && !/^[a-f0-9-]{36}$/.test(restoredImage))
          throw new Error("Invalid saved image");
        if (active) {
          state.pending = saved;
          setUncertain(saved);
          state.revision = revision;
          state.text = value ?? saved?.text ?? "";
          state.image = restoredImage;
          setText(state.text);
          setImageId(restoredImage);
          setLoadedKey(key);
        }
      })
      .catch(() => {
        if (active) setIssue("Could not restore this draft. Reopen the session to retry.");
        if (active)
          void showToast({
            style: Toast.Style.Failure,
            title: "Could not restore the local draft and pending message",
          });
      });
    return () => {
      active = false;
    };
  }, [bindingId, identity]);
  const change = (value: string) => {
    if (!identity || !ready || holder.current !== state) return;
    state.text = value;
    const edit = ++state.edits;
    setText(value);
    // Collapse edits waiting behind a save before opening another database.
    const write = state.writes.then(() =>
      edit !== state.edits
        ? undefined
        : withDraftLock(environment.supportPath, key, async () => {
            if (edit !== state.edits) return;
            await verifyRevision();
            await advance();
            if (value) await LocalStorage.setItem(key, value);
            else await LocalStorage.removeItem(key);
            state.error = undefined;
            if (holder.current === state) setIssue(undefined);
          }),
    );
    state.writes = write.catch(() => {
      state.error = "Draft not saved. Check storage or reopen the latest draft before sending.";
      if (holder.current === state) setIssue(state.error);
    });
  };
  const changeImage = async (value?: string) => {
    if (!identity || !ready || holder.current !== state) throw new Error("Wait for your local draft to restore.");
    if (value !== undefined && !/^[a-f0-9-]{36}$/.test(value)) throw new Error("Invalid image reference.");
    const previous = state.image;
    await serialize(async () => {
      await verifyRevision();
      if (state.pending || (await LocalStorage.getItem(key + ":pending")) !== undefined)
        throw new Error(
          "The previous message's delivery is unknown. Keep its original image until delivery is checked.",
        );
      if (previous !== state.image || previous !== (await LocalStorage.getItem(key + ":image")))
        throw new Error("The draft image changed in another view. Reopen the session.");
      if (value) await retainImage(value);
      await advance();
      if (value) await LocalStorage.setItem(key + ":image", value);
      else await LocalStorage.removeItem(key + ":image");
      state.image = value;
      if (holder.current === state) setImageId(value);
    });
  };
  const prepare = async (value: string, generation: string, selectedImage?: string, imageFingerprint?: string) => {
    if (!identity || !ready) throw new Error("Wait for your local draft to restore before sending.");
    if (selectedImage !== state.image) throw new Error("The draft image changed. Reopen Compose before sending.");
    if (selectedImage && !imageFingerprint) throw new Error("The image has not been validated. Your draft is kept.");
    if (
      state.pending &&
      (state.pending.text !== value ||
        state.pending.imageId !== selectedImage ||
        state.pending.imageFingerprint !== imageFingerprint)
    )
      throw new Error(
        "The previous message's delivery is unknown. Retry its original text and image before sending a different message.",
      );
    if (state.pending && state.pending.generation !== generation)
      throw new Error(
        "The Agent session changed while message delivery was unknown. Check the original Agent before retrying.",
      );
    const expected = state.pending;
    return serialize(async () => {
      if (holder.current !== state || state.error) throw new Error(state.error || "The draft target changed.");
      await verifyRevision();
      const raw = await LocalStorage.getItem<string>(key + ":pending");
      if (raw !== JSON.stringify(expected) || state.pending !== expected)
        throw new Error("A previous send changed in another view. Reopen the session and check delivery.");
      if (state.image !== selectedImage || (!expected && state.text && state.text !== value))
        throw new Error("The draft changed. Review it before sending.");
      const attempt = expected ?? {
        id: randomUUID(),
        text: value,
        generation,
        revision: state.revision,
        ...(selectedImage ? { imageId: selectedImage, imageFingerprint } : {}),
      };
      await LocalStorage.setItem(key + ":pending", JSON.stringify(attempt));
      state.pending = attempt;
      if (holder.current === state) setUncertain(attempt);
      return attempt;
    });
  };
  const clearIf = async (sent: string, sentImage?: string, attemptId = state.pending?.id) => {
    if (!identity) return false;
    try {
      return await serialize(async () => {
        const [savedText, savedImage, raw, revision] = await Promise.all([
          LocalStorage.getItem<string>(key),
          LocalStorage.getItem<string>(key + ":image"),
          LocalStorage.getItem<string>(key + ":pending"),
          LocalStorage.getItem<string>(key + ":revision"),
        ]);
        const attempt = state.pending;
        if (
          raw !== JSON.stringify(attempt) ||
          attemptId !== attempt?.id ||
          (attempt && (attempt.text !== sent || attempt.imageId !== sentImage))
        )
          return false;
        const match = () => state.text === sent && state.image === sentImage;
        const clear =
          match() &&
          savedText === sent &&
          savedImage === sentImage &&
          revision === state.revision &&
          (!attempt || attempt.revision === revision);
        if (clear) {
          await advance();
          await LocalStorage.removeItem(key);
          if (match()) {
            await LocalStorage.removeItem(key + ":image");
            state.image = undefined;
            if (holder.current === state) setImageId(undefined);
            if (state.text === sent) {
              state.text = "";
              if (holder.current === state) setText("");
            }
          }
        }
        if (attempt) {
          await LocalStorage.removeItem(key + ":pending");
          state.pending = undefined;
          if (holder.current === state) setUncertain(undefined);
        }
        return clear && state.image !== sentImage;
      });
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could not clear the sent draft; its retry ID is kept" });
      return false;
    }
  };
  const reject = async (messageId: string) => {
    if (!identity) return;
    await serialize(async () => {
      if (
        state.pending?.id !== messageId ||
        (await LocalStorage.getItem(key + ":pending")) !== JSON.stringify(state.pending)
      )
        return;
      await LocalStorage.removeItem(key + ":pending");
      state.pending = undefined;
      if (holder.current === state) setUncertain(undefined);
    });
  };
  return { text, imageId, change, changeImage, clearIf, prepare, reject, ready, issue, uncertain };
}
