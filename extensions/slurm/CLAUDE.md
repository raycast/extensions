# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Raycast extension (TypeScript + React) that drives `squeue` / `scontrol` / `scancel` over SSH against one or more Slurm clusters. There is no agent on the cluster — everything is parsed from the textual output of stock Slurm commands. The user picks clusters from `~/.ssh/config`; the extension never edits that file.

## Commands

```bash
npm run dev          # ray develop — live-reload the extension in Raycast
npm run build        # ray build -o dist
npm run lint         # ray lint (wraps @raycast/eslint-config)
npm run fix-lint     # ray lint --fix
npm run typecheck    # tsc --noEmit
npm run publish      # npx @raycast/api@latest publish

# Demo mode: intercepts all SSH calls and serves fixtures from src/lib/demo.ts.
# Mock output still flows through the real parsers, so wire-format drift surfaces immediately.
RAYCAST_SLURM_DEMO=1 npm run dev
```

Raycast commands themselves are declared in `package.json` under `commands[]` — each entry maps to a same-named `.tsx` file in `src/` (e.g. `manage-jobs` → `src/manage-jobs.tsx`). The `mode` field controls the UI surface (`view`, `menu-bar`).

## Architecture

### SSH transport (`src/lib/ssh.ts`)

All cluster I/O goes through OpenSSH with multiplexing enabled. A single ControlMaster connection is opened once and reused for subsequent commands; this is what makes the UI feel instant and what the **Select Clusters** view actually manages.

- `ControlPath` lives under `/tmp/raycast-slurm-<uid>/ssh-%C`. **Do not move it under `~/Library/Caches` or similar** — macOS caps `sun_path` at 104 bytes, and `%C` expands to a 40-char SHA1.
- `ControlPersist` defaults to `12h` (overridable via the `controlPersist` preference). `closeMaster()` is what "logout" in **Select Clusters** invokes (`⌘⇧X`).
- Non-interactive auth uses `BatchMode=yes`; when that fails with `SshAuthError`, the UI offers `openMasterInTerminal()` which opens a real Terminal window for password / 2FA, then the user comes back to Raycast.
- `requireHostInConfig()` validates the alias against `~/.ssh/config` before any connection attempt. Positive results are memoized for the process lifetime; negative results are not, so the user can fix the config and retry without restarting Raycast.

### Remote prologue (`src/lib/remote.ts`) — portability across sites

Every command `runSsh` / `spawnSsh` sends is wrapped by `wrapRemote()`: a POSIX `sh` script, base64-encoded inside `sh -c '…'` so the quoting survives any login shell (bash, zsh, tcsh, fish). It:

- runs our `;` / `||` / `2>/dev/null` syntax under `sh`, never the user's login shell;
- `unset`s Slurm's output knobs (`SLURM_CLUSTERS`, `SLURM_TIME_FORMAT`, `SQUEUE_*`, `SACCT_*`, `SPRIO_*`, `SINFO_*`) and pins `SLURM_TIME_FORMAT=standard` + `LC_ALL=C`. `SLURM_CONF` is kept;
- finds Slurm when it isn't on the non-interactive PATH: common prefixes (`/opt/slurm/bin`, …), then a login shell with `module load slurm`. The discovered PATH / SLURM_CONF / LD_LIBRARY_PATH is echoed back and cached per host in `ssh.ts` (`learnedEnv`), so only the first call pays. No Slurm at all → `slurm-missing` error kind with a fix-it hint;
- prints `__RAYCAST_SLURM_OUT__` on stdout and stderr right before the command. Everything above it (banners, `.bashrc` chatter) is discarded by `unwrapStdout` / `unwrapStderr`. A stderr marker also proves the login succeeded, so `ssh.ts` never reports a Slurm "Permission denied" as an SSH auth failure.

Demo mode intercepts before wrapping, so `demo.ts` still dispatches on the bare command. Long-running streams must stop their remote work when the channel closes: `spawnSsh` keeps stdin open and `streamJobMetrics` runs `srun` in the background with a stdin watcher that kills it on EOF — without that, closing the job detail left `srun --overlap` monitoring steps running inside the job indefinitely.

### Explaining missing features (`src/lib/site.ts`, `src/lib/explain.ts`)

A blank chart must never look like a bug. `fetchSitePolicy(host)` reads `PrivateData`, `PriorityType`, `SchedulerType`, `AccountingStorageType` from `scontrol show config` once per process (failures → `null`, no note). `explain.ts` turns policy + tool failures into one-line reasons: hidden jobs in All Jobs (`PrivateData=jobs`), no fairshare (`priority/basic`, `sshare` missing / refused / no slurmdbd — the snapshot keeps sshare's error line in `fairshareError`), no start estimates (`sched/builtin`), and why live metrics failed (srun < 20.11, steps not allowed, job ended). Use these notes only to explain, never to gate a fetch.

### SSH config parsing (`src/lib/ssh-config.ts`)

Uses the `ssh-config` parser plus a manual `Include` expander (the parser doesn't follow `Include` directives). Globs are resolved with `fast-glob`, paths starting with `~/` are expanded, and `Include` recursion is cycle-safe via a `visited` set. Wildcard hosts (`*`, `?`, `!`) are skipped — only concrete aliases become selectable.

`loadConfigState()` returns a tagged union (`ok` / `missing` / `empty` / `unreadable`) so the UI can render specific copy for each failure mode rather than a generic error.

### Per-cluster fanout (`src/lib/multi.ts`)

The `fetchPerCluster(hosts, fn)` helper is the standard pattern for any command that touches multiple clusters. It:

1. Runs `fn(host)` in parallel via `Promise.allSettled`.
2. Wraps each result in `ClusterResult<T>` = `{ host, ok: true, data } | { host, ok: false, error: SshErrorInfo }`.
3. Classifies failures with `classifySshError()` so the UI can render per-cluster error rows (via `ClusterAuthRow`) alongside successful clusters.

**Never let one cluster's failure abort the others.** All views (`manage-jobs`, `all-jobs`, `node-utilization`, `menu-bar`, `resources`) follow this pattern.

### SSH error classification (`src/lib/errors.ts`)

Stderr patterns are matched to `SshErrorKind` (`auth`, `host-key`, `unknown-host`, `host-not-in-config`, `refused`, `timeout`, `network`, `remote-cmd`, `unknown`). Each kind carries a structured `{ title, message, hint, raw }`. When extending this, prefer adding a new kind over inventing new copy at the call site — the UI already knows how to render kinds (e.g. `ClusterAuthRow` triggers "open in Terminal" for `auth`).

`SshAuthError` is a subclass kept for `instanceof` checks in `select-cluster.tsx`; new error kinds should use the base `SshError` plus the discriminator.

### Slurm parsing (`src/lib/slurm.ts`)

- **Two-call pattern for AllocTRES**: `squeue -o "%i|...|%b"` only gives the requested GPU shorthand (`%b`). To get the full `AllocTRES` string we issue a second `squeue -O ALLOC_TRES_FMT` in the same SSH command (separated by `echo '---ALLOC---'`) and join the maps to the primary `%i` column. The `-O` format and the fixed-width slice offsets in `parseAllocTres` must stay in lockstep, so both derive from `ALLOC_JOBID_WIDTH` / `ALLOC_TASKID_WIDTH` / `ALLOC_TRES_FMT` (`ArrayJobID:24,ArrayTaskID:24,tres-alloc:512`); the demo's `jobToAllocRow` pads to the same widths. **Array jobs** are why the map is _not_ keyed on `-O JobID`: for a RUNNING array task that field prints the task's own underlying JobID (`6644_33` → `6718`), which `%i` never exposes — so a JobID-keyed lookup misses for every running array task and falls back to `%b`, which is `N/A` on clusters that request GPUs via `--gpus=N`, silently dropping the GPU/mem tag (worst in the node drill-down, whose `-t RUNNING` alloc call has no pending-array row to lean on). Instead `parseAllocTres` reconstructs the `%i` notation from `ArrayJobID` + `ArrayTaskID`: numeric task id → `6644_33` (running, exact match), `N/A` → ArrayJobID alone (non-array), range `28-50%2` → ArrayJobID (pending). `allocForJob()` then does exact-then-suffix-stripped lookup so a pending range (`%i` = `5818_[28-50%2]`) still resolves via its base ArrayJobID; all three join sites (`listAllJobs`, `listJobs`, `joinAlloc`) go through it.
- **Job names may contain `|`** (and spaces): every `-o` row goes through `splitRow(row, fieldCount, nameIndex)` (`rows.ts`), which folds surplus fields back into the name column; `showJob` tokenizes with `spacedValues` so `JobName=my run` stays whole. When adding a column, update the field count passed to `splitRow`.
- **Pipe-delimited primary format**: `%i|%P|%j|%T|%M|%l|%D|%C|%R|%b` (jobs) and `%i|...|%u|%b` (all jobs). Adding a column changes the index in `parseJobRow` / `parseAllJobRow` — keep both in sync.
- **Node listing needs `--future`**: `listNodes` runs `scontrol show node --future --oneliner` (falling back to the plain form for pre-20.11 controllers). Without the flag slurmctld hides FUTURE-state nodes _and_ cloud/dynamic nodes it has no address for (`Reason=NO NETWORK ADDRESS FOUND`) — on a cloud-provisioned cluster that can be every node, so `scontrol show node` answers "No nodes in the system" while `scontrol show partition` still reports them and squeue works. Symptom: Resources + Node Utilization render empty for one cluster while the job views are fine.
- **Node drill-down falls back off `-w`**: on those same cloud clusters `squeue -w <node>` rejects every node (`squeue: error: Invalid node name <node>`) even when the node has running jobs, because `-w` resolves against the controller's usable node table. `listNodeJobs` catches that specific stderr and re-runs cluster-wide `-t RUNNING` with `%N` appended to the format, matching client-side via `expandHostlist`. The fallback is error-triggered only — the cluster-wide query is heavier, so clusters where `-w` works never pay for it.
- **`tokenizeKv`** parses `Key=Value` tokens from `scontrol show node --oneliner` output. It handles quoted `Reason="..."` values and keeps the **first** occurrence of any key — duplicates are intentionally ignored.
- **`shellQuote`** is used for any user-derived value (username, jobId, file path) inserted into a remote command string. Never interpolate raw strings.

### Queue standing (`src/lib/queue.ts`)

`fetchQueueSnapshot(host, { jobId?, withRunning? })` is one SSH round trip: `sshare -a -o Account,User,FairShare` fairshare, all pending jobs in scheduler order (`squeue --sort=-p,i`, with `%Q` priority, `%S` est. start, `%Y` SchedNodes, `%E` dependency, `%a` account, `%q` QoS), optionally running jobs (`%e` end, `%N` nodes) and, for the job detail, `sprio` for every eligible pending job (`factors`, keyed by sprio's job id; look up via `factorsOf`). The command **starts with `sshare`** so the demo dispatcher can route it — every squeue-first prefix is taken. sshare/sprio are `|| true`: absent or refused tools degrade to "no fairshare / no breakdown".

- Only `Priority` / `Resources` / `None` pending jobs compete; Dependency / held / limit-blocked jobs are never "ahead" of anyone. Position is a priority rank — backfill can still start a lower-ranked job earlier, which is why the est. start is shown next to it.
- `sprio` omits jobs that aren't eligible yet (Dependency), so the factor breakdown is optional; `%Q` always carries the total.
- **Generic, not site-specific**: fairshare is per association (`fairshareByAssoc`, key `account|user`, looked up via `fairshareOf(snap, job)` with the user's best value as fallback); sshare's indented parent/account rows (empty User) are skipped; QoS names come from `%q` and are never assumed. Demo mode mixes `normal`/`high` QoS and prints account parent rows to keep these paths exercised.
- Users: My Jobs (per-row `#pos/of · priority` or `after <dep>` chip, fairshare rank among users in the section subtitle (`fairshare rank 7/8`; never the raw value — one fairshare metric per extension), 30 s tick, only for clusters with something pending) and the job detail's pending body.

The job detail view has **no log feature** (removed on purpose) and must fit one screen without scrolling: the sidebar holds only fixed facts, running-job utilization is an inline SVG bar chart in the main panel (`src/lib/util-chart.ts`, a base64 `data:image/svg+xml` markdown image; one row per GPU, compute + memory columns, colours follow `environment.appearance`), and the pending view is deliberately plain: a headline with the expected start ("Expected to start in 4h 10m · Today 21:36"), then — for a job competing on priority — a `queueStrip` (one tile per competing job, front of the line on the left, this job solid purple "you", the owner's other jobs purple-outlined, each tile labelled with its estimated start — order and start can disagree because of backfill; long queues elided to "+N" tiles that say how many of them are the owner's; `QueueStanding.behind` feeds the right side), and a "Fairshare + QoS priority in this line" chart: one row per association × QoS with jobs in the line, best first, this job's row highlighted. The number is Slurm's own priority points — sprio's fairshare term plus its QoS term, the same unit as the sidebar's Priority — and the bar stacks them (fairshare solid, QoS light). Age and other per-job terms are left out. One metric per screen: only when sprio has nothing (priority/basic, sprio missing) does it fall back to plain 0–1 fairshare per association. Never split plain fairshare by QoS: QoS doesn't change fairshare, so those rows would repeat one value. No explanatory prose (users know the concept) and no list of running jobs to wait for (removed on purpose). Dependency-blocked jobs get the dependency chart instead; held/limited jobs get the reason gloss. No per-job list of the queue ahead, no priority arithmetic in the body (the number is in the sidebar).

### Node charts (`src/lib/node-chart.ts`)

HPC Util's per-cluster "Overview" row and HPC Info's shape detail render `nodesChart()` — the same SVG language as `util-chart.ts` (whose `THEMES`/`TONES`/`esc`/`svgImage` it imports): an "all" total row, then one row per node (CPU, memory, GPU cells). "load" mode = live CPU load / memory in use / GPU alloc + dashboard util; "alloc" mode = allocated cores / memory / GPUs. To stay on one screen it shrinks rows (26 → 20 → 16 px), then falls back to a node-state tile strip + one row per node shape (or "⋯ N more"). `compressHostlist()` in `hostlist.ts` is the inverse of `expandHostlist`.

### Per-job usage (`src/lib/job-usage.ts`, `src/lib/use-job-usage.ts`)

Job lists show only **GPU util and VRAM** per running job (CPU/RAM were dropped from rows on purpose). `fetchJobUsage(host, jobs, me)` → `Record<jobId, JobUsage>`:

- **GPU dashboard** first — util + VRAM % for _everyone's_ jobs (only where such a dashboard runs).
- **`sstat -a -j <ids> --format=JobID,TRESUsageInTot`** for your own GPU jobs the dashboard doesn't cover (`gres/gpuutil`, `gres/gpumem`). slurmd answers other users' steps with "Invalid user id" even with `PrivateData=none`. VRAM there is absolute (no capacity), so those rows show "12 GB" instead of a percent. The `.extern` step is skipped (garbage cpu field).

`useJobsUsage` refetches when the set of running job ids changes and on a 20 s tick; failures are swallowed. Demo mode mocks `sstat` (`buildSstatResponse`).

### Row chips (`src/lib/row-ui.ts`)

**List ("overview") views show GPU figures only; CPU and RAM live solely on the detail pages** (job detail, HPC Util cluster overview, HPC Info shape detail). `jobRowAccessories` / `nodeAccessories` / `gpuAccessories` build every row's right-hand side as **icons + numbers, words in tooltips**:

- progress ring = GPU compute — job rows: util, green (orange < 30%); node / cluster Overview rows: GPUs allocated + util, coloured by availability (red = all allocated, yellow = some, green = none),
- blue/red fill bar (`fillIcon`, a data: SVG with literal hex colours) = GPU memory in use (job: VRAM; node: over allocated GPUs via `allocatedVramPct`),
- running jobs: grey ring = share of the time limit used, text = **time left** ("3h 12m left"); pending jobs: hourglass + **time to start** ("in 6h 58m", from the queue snapshot's `%S` via `useQueueSnapshots` / `estStartOf` in `use-queues.ts`; "—" until Slurm estimates it). Never elapsed duration.

Each fact appears once per row; partition and CPU/memory allocation live in the allocation chip's tooltip. Pending rows show either the queue chip (`#4/10`, `after 61933`) or the reason, never both. CPU-only nodes have no usage chips. Kept out of `format.ts` because `Icon` / `getProgressIcon` aren't in the fixture exporter's stubs.

### GPU dashboard (`src/lib/gpu-dashboard.ts`)

Some clusters run a web app next to slurmctld that polls nvidia-smi on every node and attributes each GPU to the job holding it. It gives what Slurm cannot: _actual_ utilization, VRAM, temp and power, for **every user's** jobs. This file is the entire boundary to it — a service we don't control, whose schema has already moved once, so every parse assumption lives here.

- `fetchGpuDashboard(host)` → `GpuDashboard | null`. **Never throws**; `null` means "no dashboard, render what we rendered before". Every caller must degrade silently.
- **Discovery is generic, not aliased**: the service answers on the login node's loopback (`curl -sk https://localhost/api/nodes`), so no hostname is hardcoded and none is derived (`hostname -f` returns a bare short name on some clusters). One SSH round trip issues both curls split on `---GPUJOBS---`; `|| true` keeps an absent service from becoming an `SshError`.
- **Negative capability results are memoized** per host per process — unlike `requireHostInConfig`'s `knownHosts`. These sit on a 10 s poll and most clusters have no dashboard. Cost: a dashboard appearing mid-session needs a ⌘R.
- **Return plain records, never `Map`s.** Callers hold this in `useCachedPromise`, whose cache round-trips through JSON — a `Map` returns as `{}` and silently blanks every reading.
- **Array-job join, same trap as AllocTRES**: `/api/nodes` reports each GPU's holder as a plain integer JobID, which for a _running_ array task is the task's own underlying id, not the `%i` notation our job lists key on. `/api/jobs` carries `array_job_id` / `array_task_id`, so it's the translation table (`buildJobIdMap`) — and `array_job_id` is `0`, not `null`, for non-array jobs, hence the falsiness test.
- **Aggregation is allocated-only**: mean util over GPUs with a non-null `job_id`, never over all GPUs, so a node with 2 of 4 GPUs busy at 100% reads 100%. This matches the service's own `summary.avg_util`, which divides by `gpus_used`.
- **Job detail prefers the dashboard, but per _metric_, not per view.** It covers all GPU figures for any owner; the `srun --overlap` streamer stays because it's the only source on other clusters _and_ the only source of per-job cgroup CPU/RAM anywhere (`/api/jobs` carries _allocated_ cpus/mem, not usage). `useJobMetrics(host, jobId, enabled)` gates the subscription rather than the call site, since a conditional hook isn't an option.
- Demo mode: phoenix serves a dashboard, nimbus deliberately doesn't, so both paths stay exercised. phoenix's array task carries a different numeric id from its `%i` form on purpose — that's the regression test for the join.

### Format helpers (`src/lib/format.ts`)

`nodeAccessories(node, dash?)` (in `row-ui.ts`) builds the node chips shared by Node Utilization and its drill-down. The state chip is **conditional** — hidden for ordinary states (idle/allocated/mixed/planned/completing) because the row's coloured circle already says it, shown for notable ones (down/drain/fail/maint/reserved/…) because there the colour is lossy (red covers DOWN _and_ DRAINED _and_ FAIL). When shown it prints the **full** compound state: using only the leading flag rendered `MIXED+DRAIN` as a purple "MIXED" beside a red circle, hiding the drain. A node that is unavailable _and_ empty (`cpuAlloc === 0`) shows the state chip alone. `shortNodeState` now has no callers but must stay — it's in the golden-fixture parity contract of the native macOS port, which lives in its own repo ([p-koenig/slurmbar](https://github.com/p-koenig/slurmbar); its `scripts/export-fixtures.ts` imports this repo's `src/lib` from a sibling checkout and relies on `demo.ts`'s `RAYCAST_SLURM_FIXTURE_LOG` hook). Keep exported function names and outputs stable.

`shortDuration` trims Slurm durations to `h:mm`, handling `MM:SS` / `HH:MM:SS` / `D-HH:MM:SS` and passing `UNLIMITED` / `INVALID` through untouched. Sub-hour values become `0:MM`, never a bare `45` that would read as 45 hours.

GPU counts are extracted from four different Slurm representations: `gres/gpu:<model>=N` (TRES typed), `gres/gpu=N` (TRES generic), `gres/gpu:<model>:N` (per-node gres / `squeue %b` on pending jobs, e.g. `gres/gpu:A100:4`, MIG `gres/gpu:2g.10gb:1`, untyped `gres/gpu:1`), and `gpu:<model>:N` (GRES legacy). `gpuLabelFromTres`/`gpuInfoFromTres`/`gpuCountFromTres` try them in that order — the typed `=` form first, so AllocTRES (which contains both `gres/gpu=N` and `gres/gpu:<model>=N`) surfaces the model name. The colon form matters because a pending job's GPU comes only from `%b` (AllocTRES isn't populated yet). `prettifyGpuModel` converts `rtx_pro_6000` → `Rtx Pro 6000`.

### Active-host persistence (`src/lib/ssh-config.ts`)

`getActiveHosts()` reads `activeHosts` from `LocalStorage` (JSON array). There is a **one-time legacy migration** from the old single-host `activeHost` key — it reads, persists as `[activeHost]`, and removes the legacy key. Don't add new legacy keys; if you change the storage shape again, write a new migration step here.

### React conventions

- **My Jobs and All Jobs are one component**: `src/lib/components/JobList.tsx` (`mode: "mine" | "all"`) owns search, pagination, the cluster filter, sections and row actions; the two commands only fetch. `mode` decides the owner chip (all) vs. the queue chip and fairshare header (mine). Shared helpers live in `src/lib/jobs.ts` (state counts, search haystack) and `src/lib/components/NoHostView.tsx`. This split came from the Raycast store review — keep it rather than duplicating list code per command.

- Data fetching is `useCachedPromise` from `@raycast/utils`, keyed on a stringified version of the inputs (e.g. `usersKey = "host1=user1|host2=user2"`). The key string is the dependency the cache compares on.
- **Every screen updates live and silently.** Polling goes through `usePoll(tick, ms, enabled)` (`src/lib/live.ts`), which reads the callback through a ref so re-renders never restart the timer. Views pass `isLoading={isLoading && !data}` so the loading bar shows only on first load, and background fetches use `onError: () => {}` (first-load errors render in the view; a failed tick keeps the last good data). Intervals: 10 s job lists / node drill-down / GPU dashboard, 15 s running job detail and cluster connection state, 20 s usage + menu bar (while open), 30 s pending detail, queue snapshots, node views. Finished jobs stop polling.
- Command subtitles (the tag shown in Raycast's root search) are updated via `updateCommandMetadata({ subtitle })` after each fetch — this is how the menu bar / job list show live counts without being open.

## Conventions

- **Prettier**: `printWidth: 120`, double quotes, trailing commas everywhere. Defined in `.prettierrc`.
- **TS strict mode** is on; `isolatedModules: true`, JSX is `react-jsx`. Lib is `ES2023`, target `ES2022`, module `commonjs` (Raycast runtime).
- **`raycast-env.d.ts`** is generated by `ray develop` from `package.json`'s `preferences` / `commands` — do not edit by hand; change `package.json` and let `ray` regenerate it.
