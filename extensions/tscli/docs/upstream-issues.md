# tscli upstream issue drafts (not yet filed)

> Target repo: `jaxxstorm/tscli` · Baseline: `v0.12.0`
> Status: **drafts, not filed**. Identifiers use placeholders (`<tailnet>`/`<nodeId>`); no real credentials.
> Verified via upstream source (`pkg/apitype/models.go`) plus local command-surface/behavior probes.
>
> **Review convergence**: 6 original candidates → 3 genuine tscli defects (below). Withdrawn/redirected:
> - `tags dropped`: **withdrawn (misdiagnosis)** — the Device struct defines `Tags []string json:"tags,omitempty"`; absent tags in output only means the device is untagged (omitempty hides empty), not dropped.
> - `keys create --user`: low severity, deferred (only blocks naming a *different* owner user, not the credential-owner default path).
> - `list invites user` 404: **redirected to the Tailscale platform** — `/user-invites` is under no OAuth scope; a credential-type/scope-catalog gap, not a tscli bug.
> - `networking_settings no command`: **not valid** — `get/set settings` already covers the networking fields (httpsEnabled/regionalRoutingOn/routeSelection).
>
> Plan exclusion: the dev account is **Personal**; all three below are struct/command-surface/local-code facts independent of subscription (a plan gate would be a 403 `feature not available on current billing plan` *after* the HTTP request, which is different).

---

## Issue 1 — Device JSON omits `advertisesExitNode` (struct field missing)

**Title:** `list devices` / `get device` drop `advertisesExitNode` — Device struct lacks the field

**Body:**

The `Device` struct in `pkg/apitype/models.go` (element of `DeviceListResponse.Devices`) does not define an `advertisesExitNode` field. The Tailscale API `GET /api/v2/tailnet/{tailnet}/devices?fields=all` returns `advertisesExitNode` (boolean) per device, but because Go's `json.Unmarshal` ignores unknown fields and the command re-marshals the typed struct (`json.Marshal(response.Devices)`), the field is silently dropped from tscli's JSON output.

Note: `tags` IS defined (`Tags []string json:"tags,omitempty"`) and is preserved when non-empty — this issue is specifically about `advertisesExitNode`, which has no corresponding struct field at all (no embedded struct contributes it either).

**Repro:**
```
tscli list devices --all -o json
# → no "advertisesExitNode" key on any device, including devices that advertise exit nodes
tscli get device --device <nodeId> --all -o json
# → same omission
```
`--debug` confirms the request is `GET …/devices?fields=all` (the API returns the field; tscli's struct does not capture it).

**Expected:** `advertisesExitNode` present in device JSON (add `AdvertisesExitNode bool json:"advertisesExitNode,omitempty"` to the Device struct).

**Impact:** clients cannot enumerate exit-node-capable devices from tscli; any "list exit nodes" feature has no data source.

**Environment:** tscli 0.12.0, Tailscale SaaS (Personal plan — exit-node advertising is available on Personal, so this is not plan-gated).

---

## Issue 2 — No command to delete a single device by ID

**Title:** Add single-device delete (`DELETE /devices/{id}`); `delete device` only covers invite/posture/routes

**Body:**

`tscli delete device` exposes only three subcommands — `invite`, `posture`, `routes` — and `tscli delete devices` (plural) bulk-deletes *disconnected* devices by a last-seen window. There is no command wrapping the single-device endpoint `DELETE /api/v2/tailnet/{tailnet}/devices/{id}`, so a specific device cannot be removed by ID.

**Repro:**
```
tscli delete device --help
# COMMANDS: invite | posture | routes   (no device-body delete)
tscli delete devices --help
# bulk disconnected-device cleanup (--last-seen window, --confirm), not single-device
```

**Expected:** a `delete device --device <nodeId>` (or similar) wrapping `DELETE /devices/{id}`, with a confirmation flag consistent with `delete devices --confirm`.

**Impact:** cannot remove one specific device (e.g. a retired device that was seen recently and thus falls outside the disconnected-window bulk flow) without resorting to the Admin Console or raw API.

**Environment:** tscli 0.12.0. The API endpoint exists and is available on Personal; this is a tscli command-surface gap, not plan-gated.

---

## Issue 3 — `list logs config` fails with a local credential error despite valid global config (no HTTP sent)

**Title:** `list logs config` doesn't read global OAuth config — local credential error, request never fires

**Body:**

With a valid OAuth profile configured in `~/.tscli.yaml` (other commands such as `list devices`, `get settings`, `list users` work fine with the same credentials), `tscli list logs config` fails immediately with:

```
Either api-key or both oauth-client-id and oauth-client-secret are required.
```

With `--debug`, **no HTTP request is emitted** — the failure is in the subcommand's local credential validation, which appears not to read the global config/profile the way other commands do. This is distinct from a scope/plan rejection (which would be a 404/403 *after* the request fires).

**Repro:**
```
# valid OAuth profile in ~/.tscli.yaml
tscli list devices -o json        # → 200, works
tscli list logs config -o json    # → local error above
tscli list logs config --debug    # → error only; no "GET /…/logging/configuration" line
```

**Expected:** the subcommand resolves credentials from the same global config/profile as other commands and issues `GET /api/v2/tailnet/{tailnet}/logging/configuration`.

**Impact:** audit-log configuration reads are unusable via tscli even with correctly configured credentials and the `logs:configuration:read` scope granted.

**Environment:** tscli 0.12.0, OAuth trust credentials (Personal plan; `logs:configuration:read` is grantable on Personal — the bug is local credential resolution, not plan-gated).
