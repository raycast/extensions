import { Fragment, useEffect, useState } from "react";
import * as fs from "fs";
import { execFile, spawn } from "child_process";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  popToRoot,
  showToast,
  Toast,
  type LaunchProps,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { loadTunnels, updateTunnels } from "./store";
import { stripCorruptMarker } from "./lib/tunnels";
import {
  decideSave,
  validateSetupForm,
  type PortRowInput,
  type SaveDecision,
} from "./lib/ui-decisions";
import {
  SSH_TEST_DEADLINE_MS,
  localPortGate,
  portHolderStatus,
  probeVerdict,
  sshTestArgs,
  verdictToast,
  type LocalPortStatus,
  type ProbeResult,
} from "./lib/test-decision";
import {
  SSH_BASE_ARGS,
  buildForwardArgs,
  ensureRunning,
  getProcessCmd,
  isOurs,
  stopTunnel,
} from "./ssh";
import type { PortMapping, TunnelConfig, TunnelDirection } from "./types";

interface SetupValues {
  name: string;
  host: string;
  keyPath: string[];
}

/** Một row mapping đang gõ (string — chưa parse) — PortRowInput from lib. */
type RowState = PortRowInput;

/**
 * F007/#18: LIVE test-ssh children only. A child is added synchronously
 * right after spawn — before anything can await on it — and self-removes
 * via its once-exit/once-error listeners when dead, so this set only ever
 * holds children that are still alive and therefore still need killing on
 * a teardown path. It is NEVER cleared while children may be live (that
 * would break "every spawned test child ∈ testChildren until dead").
 */
const testChildren = new Set<import("child_process").ChildProcess>();
let testing = false;
/**
 * Review-round-1: per-run generation token. testChildren/testing carry no
 * per-run identity — unmount/save cleanup bumping runSerial is what makes a
 * run SUSPENDED inside a pre-spawn await (lsof / toasts) bail instead of
 * birthing an ssh into a dead component, and makes a stale run's finally
 * skip clearing a flag it doesn't own.
 */
let runSerial = 0;

/**
 * #18: last line of defense — extension teardown must not leak a test ssh
 * (a non-detached ssh holds the -L port until it exits). 'exit' handlers
 * run without further event-loop turns, so only a synchronous kill works —
 * SIGKILL, not the TERM→KILL grace used elsewhere.
 *
 * Accepted bound: a hard SIGKILL on the extension itself cannot run this
 * hook. The residue is bounded — the child is non-detached so it dies by
 * SIGPIPE on its next stderr write after the pipe end is gone, and sshd's
 * own LoginGraceTime bounds a pre-auth straggler. Documented, not zero.
 */
process.on("exit", () => {
  for (const c of testChildren) {
    try {
      c.kill("SIGKILL");
    } catch {
      /* already dead */
    }
  }
});

/**
 * TERM + unref'd 1s KILL-escalation for ONE test child. Used for the
 * per-run post-verdict kill (a live verdict must kill only THIS run's
 * child — killing the whole set would let run A reap run B's live probe)
 * and by the set-wide teardown below.
 */
function terminateTestChild(child: import("child_process").ChildProcess): void {
  try {
    child.kill("SIGTERM");
  } catch {
    /* already dead */
  }
  setTimeout(() => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already dead */
    }
  }, 1_000).unref();
}

/**
 * Kills every live tracked test child — correct for TEARDOWN paths only
 * (unmount / save / delete / process-exit), where killing everything is
 * the intent. Deliberately does NOT clear the set: each child's spawn-time
 * 'exit' listener removes it when it actually dies, so the process-exit
 * hook above can still see a TERM-resistant ssh inside the grace window.
 */
function terminateTestChildren(): void {
  for (const c of testChildren) {
    terminateTestChild(c);
  }
}

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

/**
 * fs-dependent key-file checks — injected into the pure validateSetupForm
 * (I/O stays outside lib/). `.pub` suffix is checked in the pure layer
 * (no fs needed); here we verify existence + sniff the content header for
 * a pubkey line (a renamed id_ed25519.pub would pass the suffix check).
 */
function keyFileError(keyV: string): string | null {
  if (!keyV || /\.pub$/i.test(keyV)) return null; // handled by the pure checks
  if (!fs.existsSync(keyV)) return `Key file not found: ${keyV}`;
  try {
    const head = fs.readFileSync(keyV, "utf8").trimStart().slice(0, 64);
    if (
      head.startsWith("ssh-ed25519 ") ||
      head.startsWith("ssh-rsa ") ||
      head.startsWith("ecdsa-sha2-")
    ) {
      return "This file contains a PUBLIC key — select the PRIVATE key (starts with -----BEGIN ... PRIVATE KEY-----)";
    }
  } catch {
    /* unreadable — let ssh report */
  }
  return null;
}

/** First error as toast title; the rest aggregate into the message (#19). */
async function showValidationErrors(errors: string[]): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: errors[0] ?? "Invalid tunnel config",
    message: errors.length > 1 ? errors.slice(1).join(" · ") : undefined,
  });
}

export default function Setup(
  props: LaunchProps<{ launchContext?: { tunnelId?: string } }>,
) {
  const [editing, setEditing] = useState<TunnelConfig | null>(null);
  const [loaded, setLoaded] = useState(false);
  // #11: an edit-mode tunnelId that doesn't resolve must NOT fall through to
  // Add-mode — saving would create a DUPLICATE tunnel while the user thinks
  // they edited the old one.
  const [notFound, setNotFound] = useState(false);
  // loadTunnels() === null means storage CORRUPT — distinct from notFound
  // (load succeeded but the id is absent). Conflating them claims "deleted
  // elsewhere" for what is actually an unreadable store.
  const [loadFailed, setLoadFailed] = useState(false);

  // controlled state — Test Connection đọc giá trị CHƯA SAVE
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  // default 1 row trống — thêm mapping qua Add Port Mapping (⌘⇧P)
  const [rows, setRows] = useState<RowState[]>([
    { local: "", remote: "", direction: "L" },
  ]);
  const [keyPath, setKeyPath] = useState<string[]>([]);

  // F007/#18: khi form đóng (unmount) — kill mọi ssh test đang chạy, không
  // để orphan giữ port. terminateTestChildren kills without clearing: each
  // child's own 'exit' listener drops it from testChildren when it dies.
  useEffect(() => {
    return () => {
      // Bump the generation BEFORE killing: a testConnection run suspended
      // in a pre-spawn await must observe run !== runSerial and bail — never
      // spawn an ssh after the component is dead (review-round-1 defect).
      ++runSerial;
      terminateTestChildren();
      testing = false;
    };
  }, []);

  // Greptile r3: shared async-read hook instead of a hand-rolled
  // useState+useEffect load (data-hooks rule). `ts` resolves to the
  // TunnelConfig[] | null contract — null = corrupt storage, NOT empty.
  const { data: ts } = usePromise(loadTunnels);

  // On data arrival: the corrupt-null branch and the #11 notFound logic —
  // identical semantics to the old mount-load effect.
  useEffect(() => {
    if (ts === undefined) return; // still loading
    if (ts === null) {
      // corrupt storage — NOT "empty list", NOT "tunnel missing": flag the
      // corrupt state instead of claiming the edit target was deleted.
      setLoadFailed(true);
      setLoaded(true);
      return;
    }

    const tunnelId = props.launchContext?.tunnelId;
    const target = tunnelId ? ts.find((t) => t.id === tunnelId) : null;
    if (tunnelId && !target) {
      setNotFound(true); // never silent Add-mode (#11)
    }
    setEditing(target ?? null);
    if (target) {
      // Strip the corrupt-placeholder display marker from the editable name
      // — `corrupt` self-heals on parse but the persisted NAME doesn't; a
      // save of the raw marker would write "⚠ … (corrupt config)" into a
      // now-valid tunnel's name. Only placeholders are rewritten — a
      // legitimate user name passes through verbatim.
      setName(target.corrupt ? stripCorruptMarker(target.name) : target.name);
      setHost(target.host);
      // mappings hiện có + 1 row trống ở cuối (tiện thêm tiếp)
      const existing = target.ports.map((p) => ({
        local: String(p.local),
        remote: String(p.remote),
        direction: p.direction,
      }));
      existing.push({ local: "", remote: "", direction: "L" });
      setRows(existing);
      // A corrupt placeholder's keyPath is the NUL sentinel — a path that
      // cannot exist. Loading it into the FilePicker would display a bogus
      // selection; leave it empty, the key validation still forces a real
      // private key before save.
      setKeyPath(target.corrupt ? [] : [target.keyPath]);
    }
    setLoaded(true);
  }, [ts]);

  const updateRow = (i: number, patch: Partial<RowState>) => {
    setRows((prev) =>
      prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)),
    );
  };

  /**
   * #19: one validation pass — name → host → key BEFORE port rows, errors
   * aggregated (pure core: lib/ui-decisions.validateSetupForm; the only
   * I/O is the key-file check, injected). Returns ports only when valid.
   */
  function validateForm(): { ports: PortMapping[]; errors: string[] } {
    const nameV = name.trim();
    const hostV = host.trim();
    const keyV = keyPath[0]?.trim() ?? "";
    return validateSetupForm({
      name: nameV,
      host: hostV,
      keyPath: keyV,
      rows,
      keyFileError: keyFileError(keyV),
    });
  }

  async function save(values: SetupValues) {
    const nameV = values.name.trim();
    const hostV = values.host.trim();
    const keyV = values.keyPath[0]?.trim() ?? "";
    const { ports, errors } = validateForm();
    if (errors.length > 0) {
      await showValidationErrors(errors);
      return;
    }

    // #4 routed + #1/#9: ONE updateTunnels mutator — decideSave runs against
    // the fresh base read and returns the merged object AND the runtime
    // decision together, so stop/spawn is decided on the MERGED config
    // (fresh.enabled/attempts/nextRetryAt), never the mount-time `editing`
    // snapshot. The field-diff merge keeps any concurrent writer's disjoint
    // changes instead of clobbering them (read→write gap).
    const box: { d?: SaveDecision } = {};
    const ok = await updateTunnels((all) => {
      box.d = decideSave({
        editing,
        form: { name: nameV, host: hostV, ports, keyPath: keyV },
        stored: all,
        newId: newId(),
      });
      return box.d.all;
    });
    const d = box.d; // ok guarantees the mutator ran → box.d is set
    if (!ok || !d) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cannot read tunnel config — storage corrupted",
      });
      return; // F-RR4: không save [] đè config
    }
    if (d.kind === "missing") {
      // #11: tunnel deleted while the form was open — the old code silently
      // re-added it (resurrecting a tunnel its owner already removed).
      await showToast({
        style: Toast.Style.Failure,
        title: "Tunnel no longer exists — it was deleted elsewhere",
      });
      await popToRoot();
      return;
    }

    // #18 (save-abort): a Test Connection in flight must die when the user
    // saves — otherwise it holds the -L port past the save and can conflict
    // with the ensureRunning spawn below (or linger until unmount covers it).
    // Bump runSerial too: a run suspended in a pre-spawn await (no child
    // yet → the kill above is a no-op for it) must bail before spawning a
    // probe ssh over the freshly saved config.
    ++runSerial;
    terminateTestChildren();
    // Routed low: clear the flag HERE, not only via unmount — removes the
    // popToRoot-unmount coupling (a theoretical flag wedge if unmount is
    // delayed or the component survives the save).
    testing = false;
    // #9: restart ONLY on connection-relevant changes (a rename must not
    // SIGTERM a healthy ssh mid-window). Stop always precedes spawn so the
    // old-config ssh never overlaps the new one on the same port.
    if (d.kind === "stop-then-spawn" || d.kind === "stop-only") {
      stopTunnel(d.tunnel.id); // d.tunnel.id === editing.id (update branches only)
    }
    if (d.kind === "stop-then-spawn" || d.kind === "spawn") {
      ensureRunning(d.tunnel); // d.tunnel = the MERGED config (#1)
    }

    await showToast({
      style: Toast.Style.Success,
      title: editing ? `Tunnel "${nameV}" updated` : `Tunnel "${nameV}" added`,
    });
    await popToRoot();
  }

  /**
   * Test Connection: đọc giá trị CHƯA SAVE, spawn ssh thật (không detached)
   * chạy một auth round-trip có deadline, rồi kill. Verdict + thứ ssh phải
   * chứng minh nằm ở lib/test-decision.ts (#13-stall: chỉ exit-0 mới xanh —
   * một host accept TCP rồi treo pre-auth KHÔNG BAO GIỜ báo OK).
   *
   * The old post-window net.connect(127.0.0.1) probe is GONE — the probe
   * socket had no timeout (blackhole SYN → hang forever) and only proved an
   * IPv4 listener. ExitOnForwardFailure + exit-0 already proves the -L
   * binds bound inside the proven session, covering ::1/127.0.0.1 at once,
   * so there is no connect probe left to time out (#13).
   */
  /**
   * Port-conflict handling (test connection): với -L, kiểm tra local port TRƯỚC khi spawn.
   * - listen bởi ssh của port-forward-manager (cùng host/keyPath/port args — isOurs) → "already running"
   * - listen bởi process khác → occupied (không spawn vô ích)
   * - free → spawn test như cũ
   */
  /**
   * `ownPids` = pids of LIVE testChildren at gate time — routed review item:
   * a dying/tracked probe ssh matches `isOurs` genuinely, so the holder
   * check must exclude it (portHolderStatus → free) or a probe in its TERM
   * window would read as "already-running" green.
   */
  function checkLocalPort(
    port: number,
    candidate: TunnelConfig,
    ownPids: ReadonlySet<number>,
  ): Promise<LocalPortStatus> {
    return new Promise((resolve) => {
      execFile(
        "lsof",
        ["-tiTCP:" + port, "-sTCP:LISTEN"],
        { timeout: 2_000 },
        (err, stdout) => {
          if (err) {
            resolve("free"); // lsof exit 1 = không ai listen; lỗi khác → fallback spawn test
            return;
          }
          const pid = parseInt(stdout.trim().split("\n")[0] ?? "", 10);
          if (Number.isNaN(pid)) {
            resolve("free");
            return;
          }
          const cmd = getProcessCmd(pid);
          const forwardCount =
            cmd
              ?.split(/\s+/)
              .filter((token) => token === "-L" || token === "-R").length ?? 0;
          resolve(
            portHolderStatus(
              ownPids.has(pid),
              cmd !== null &&
                forwardCount === candidate.ports.length &&
                isOurs(candidate, cmd),
            ),
          );
        },
      );
    });
  }

  async function testConnection(): Promise<void> {
    const nameV = name.trim();
    const hostV = host.trim();
    const keyV = keyPath[0]?.trim() ?? "";
    const { ports, errors } = validateForm();
    if (errors.length > 0) {
      await showValidationErrors(errors);
      return;
    }

    if (testing) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Test already running — wait for it to finish",
      });
      return;
    }
    // #13: testing is set BEFORE the first await on the run path — the old
    // code set it only after spawn, so a rapid second ⌘T interleaved inside
    // the lsof/animated-toast awaits passed the re-entry check and spawned a
    // second probe ssh. The flag lives in try/finally so EVERY path resets it.
    // `run` is this run's generation: unmount's cleanup bumps runSerial, so
    // every pre-spawn resume point re-checks it — a suspended run must never
    // spawn an ssh into a dead component, and a stale finally must never
    // clear a newer run's testing flag.
    testing = true;
    const run = ++runSerial;
    try {
      // Port-conflict check TRƯỚC khi spawn (chỉ -L; -R bind ở phía server,
      // không check local). Parallel lsof (each bounded 2s) keeps the
      // worst-case inside the <~15s invariant; localPortGate applies the
      // old first-non-free-in-row-order semantics on the settled results.
      const candidate: TunnelConfig = {
        id: "__test__",
        name: nameV,
        host: hostV,
        ports,
        keyPath: keyV,
        enabled: true,
        attempts: 0,
      };
      const lPorts = ports.filter((m) => m.direction === "L");
      // Snapshot live test-ssh pids once for all rows — lsof may outlive the
      // snapshot, but the dying-probe exclusion only needs "was a tracked
      // probe", not a continuously-fresh liveness view.
      const ownPids = new Set<number>(
        [...testChildren]
          .map((c) => c.pid)
          .filter((p): p is number => p !== undefined),
      );
      const statuses = await Promise.all(
        lPorts.map((p) => checkLocalPort(p.local, candidate, ownPids)),
      );
      if (run !== runSerial) return; // stale — component died mid-lsof
      const gate = localPortGate(
        lPorts.map((p, i) => ({ local: p.local, status: statuses[i] })),
      );
      if (gate) {
        if (run !== runSerial) return; // stale — no verdict toast either
        const t = verdictToast(gate);
        await showToast({
          style:
            t.style === "success" ? Toast.Style.Success : Toast.Style.Failure,
          title: t.title,
          message: t.message,
        });
        return;
      }

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Testing connection…",
      });
      if (run !== runSerial) {
        // Stale — no ssh may be spawned now. Dismiss the animated toast
        // FIRST: bailing with it still open orphans the "Testing…" spinner
        // forever (routed D low). Earlier bails predate this toast — this
        // is the only one that can strand it.
        void toast.hide();
        return;
      }
      // #13-stall: argv carries the REMOTE_PROOF_CMD remote command — see
      // lib/test-decision.ts for why -N is dropped at the call site (SSH_BASE_ARGS
      // stays byte-identical) and what exit-0 proves.
      const args = sshTestArgs({
        keyPath: keyV,
        host: hostV,
        baseArgs: SSH_BASE_ARGS,
        forwardArgs: buildForwardArgs(ports),
      });
      // KHÔNG detached — test xong phải kill, không để rò rỉ ssh nền.
      // A SYNCHRONOUS spawn throw (invalid args/stdio — not ENOENT, that is
      // the async 'error' event) must not escape as an unhandled rejection
      // leaving testing stuck — report it as connect-failed via the finally.
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn("ssh", args, {
          stdio: ["ignore", "ignore", "pipe"],
        });
      } catch (e) {
        toast.style = Toast.Style.Failure;
        toast.title = "SSH connect failed";
        toast.message = `spawn error: ${String(e)}`;
        return;
      }
      // #18: the child is tracked BEFORE it can be awaited on — every exit
      // path below (proof/failure/deadline-kill/unmount/save/process-exit)
      // can rely on testChildren holding it while alive. It self-removes
      // when dead so the set never reports a dead child as needing kill.
      const dropIfDead = () => {
        if (
          child.pid === undefined ||
          child.exitCode !== null ||
          child.signalCode !== null
        ) {
          testChildren.delete(child);
        }
      };
      child.once("exit", dropIfDead);
      child.once("error", dropIfDead);
      testChildren.add(child);
      let stderr = "";
      child.stderr?.on("data", (chunk: Buffer) => {
        stderr = (stderr + chunk.toString()).slice(-2_000);
      });

      const ended = new Promise<ProbeResult>((resolve) => {
        child.on("exit", (code, signal) => {
          resolve({ kind: "ended", code, signal, spawnError: null });
        });
        // spawn fail (ENOENT/EACCES): 'exit' không fire → resolve ở đây để
        // vào nhánh failure thay vì chờ tới deadline.
        child.on("error", (err) => {
          resolve({
            kind: "ended",
            code: null,
            signal: null,
            spawnError: err.message,
          });
        });
      });
      const deadline = new Promise<ProbeResult>((resolve) => {
        // unref'd: when the child ends early the deadline must not hold the
        // event loop; while the child lives it keeps the loop up anyway.
        setTimeout(
          () => resolve({ kind: "deadline" }),
          SSH_TEST_DEADLINE_MS,
        ).unref();
      });

      const verdict = probeVerdict(
        await Promise.race([ended, deadline]),
        stderr,
      );
      // Scoped to THIS run's child — review-round-1: killing the whole set
      // here would let this run reap another run's live probe. A deadline
      // verdict means the child is still alive (no proof within the
      // window) — kill it. On every ended verdict the exit listener already
      // dropped it from testChildren, so this is a no-op there.
      terminateTestChild(child);

      const t = verdictToast(verdict);
      toast.style =
        t.style === "success" ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = t.title;
      toast.message = t.message;
    } finally {
      // Only the current generation may clear the flag — a stale run's
      // finally must not clobber a remounted run's testing state.
      if (run === runSerial) testing = false;
    }
  }

  // #18-route2: delete must be confirmed — it removes the stored config AND
  // kills the live ssh. Extracted so the confirmAlert wrapper stays readable.
  async function deleteTunnel(tunnel: TunnelConfig) {
    // Save FIRST, then stop: if we stop first, a menu-bar reconnect timer
    // (waiting on backoff) would load the fresh config (still present) and respawn
    // the just-deleted tunnel ("ghost"). Save first -> fresh lookup misses -> no respawn.
    // #4 routed: merge-on-write mutator — a concurrent writer in
    // the read→write gap (e.g. a menu-bar toggle or added tunnel)
    // survives instead of being clobbered by a stale array write.
    const ok = await updateTunnels((all) =>
      all.filter((t) => t.id !== tunnel.id),
    );
    if (!ok) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Cannot read tunnel config — storage corrupted",
      });
      return;
    }
    stopTunnel(tunnel.id);
    // #18: kill any test ssh still holding a -L port (the
    // unmount cleanup covers this too — explicit so the bound
    // does not depend on popToRoot teardown timing). Same
    // runSerial bump as save(): invalidate a suspended run.
    ++runSerial;
    terminateTestChildren();
    // Routed low: clear the flag beside the bump — no reliance
    // on popToRoot unmounting the component.
    testing = false;
    await showToast({
      style: Toast.Style.Success,
      title: `Tunnel "${tunnel.name}" deleted`,
    });
    await popToRoot();
  }

  if (!loaded) {
    // Show a loading spinner instead of a blank form while the stored
    // config is being read (initial load is async).
    return <Form isLoading />;
  }

  if (loadFailed) {
    // navigationTitle removed (store review): the command title already
    // identifies this view; the state lives in the Description.
    return (
      <Form>
        <Form.Description text="Tunnel storage is corrupted — nothing was loaded or written. Fix the stored config (or report it) before editing." />
      </Form>
    );
  }

  if (notFound) {
    // #11: edit target vanished (deleted in the menu bar or another process).
    // Show an explicit not-found state — the old fall-through to Add-mode
    // would have saved a DUPLICATE tunnel under the user's belief they were
    // editing the original.
    return (
      <Form>
        <Form.Description text="This tunnel no longer exists — it was deleted elsewhere. Go back, or close this form." />
      </Form>
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          {/* KHÔNG có Form.Button trong @raycast/api (FormMembers: Checkbox/DatePicker/
              Description/Dropdown/PasswordField/Separator/TagPicker/TextArea/TextField,
              index.d.ts:3660-4000) → giữ ActionPanel + shortcut ⌘T test, ⌘P add */}
          <Action
            title="Test Connection"
            icon={Icon.Hammer}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={() => void testConnection()}
          />
          <Action
            title="Add Port Mapping"
            icon={Icon.Plus}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            onAction={() =>
              setRows((prev) => [
                ...prev,
                { local: "", remote: "", direction: "L" },
              ])
            }
          />
          {rows.length > 1 && (
            <Action
              title="Remove Last Mapping"
              icon={Icon.Minus}
              onAction={() => setRows((prev) => prev.slice(0, -1))}
            />
          )}
          <Action.SubmitForm
            title={editing ? "Save Changes" : "Add Tunnel"}
            onSubmit={(values) => void save(values as unknown as SetupValues)}
          />
          {editing && (
            <Action
              title="Delete Tunnel"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={async () => {
                // Destructive (config + live ssh) — require explicit
                // confirmation before anything is touched.
                const confirmed = await confirmAlert({
                  title: `Delete "${editing.name}"?`,
                  message:
                    "This removes the tunnel config and stops its ssh forward.",
                  primaryAction: {
                    title: "Delete",
                    style: Alert.ActionStyle.Destructive,
                  },
                });
                if (confirmed) await deleteTunnel(editing);
              }}
            />
          )}
        </ActionPanel>
      }
    >
      {/* navigationTitle removed (store review): editing context now lives
          in the form content so the edit target stays identifiable. */}
      {editing && (
        <Form.Description text={`Editing tunnel “${editing.name}”`} />
      )}
      <Form.TextField
        id="name"
        title="Name"
        placeholder="e.g. Chrome DevTools"
        value={name}
        onChange={setName}
        autoFocus
      />
      <Form.TextField
        id="host"
        title="Host"
        placeholder="user@example.com"
        value={host}
        onChange={setHost}
      />
      <Form.Separator />
      {rows.map((r, i) => (
        <Fragment key={i}>
          <Form.TextField
            id={`m${i}-local`}
            title="Local Port"
            placeholder="9222"
            value={r.local}
            onChange={(v) => updateRow(i, { local: v })}
          />
          <Form.TextField
            id={`m${i}-remote`}
            title="Remote Port"
            placeholder="9222"
            value={r.remote}
            onChange={(v) => updateRow(i, { remote: v })}
          />
          <Form.Dropdown
            id={`m${i}-direction`}
            title="Direction"
            value={r.direction}
            onChange={(v) => updateRow(i, { direction: v as TunnelDirection })}
          >
            <Form.Dropdown.Item
              value="L"
              title="-L: remote → this machine"
              icon={Icon.ArrowRight}
            />
            <Form.Dropdown.Item
              value="R"
              title="-R: this machine → remote"
              icon={Icon.ArrowLeft}
            />
          </Form.Dropdown>
          <Form.Separator />
        </Fragment>
      ))}
      <Form.Description text="Each port mapping has its own direction.\n-L: from remote to this machine\n-R: from this machine to remote\n\nExample Chrome DevTools: -L, local 9222 / remote 9222 → open http://localhost:9222." />
      <Form.FilePicker
        id="keyPath"
        title="SSH Private Key"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        canChooseFiles={true}
        value={keyPath}
        onChange={setKeyPath}
      />
      <Form.Description text="Separate key per tunnel. SSH runs with BatchMode=yes — never prompts for password." />
    </Form>
  );
}
