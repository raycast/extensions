# API Scope Reference (Tailscale OAuth / API Token)

Required Tailscale API **scope IDs** per feature, the current grant set, and the rules for diagnosing permission problems. Authoritative source: <https://tailscale.com/docs/reference/trust-credentials>.

**Conventions:** read scopes end in `:read`; **write scopes are the bare name** (`dns`, `devices:core`, …). All are tailnet-level except `tailnets:read` / `tailnets` (org-level). A bare write scope implies the corresponding read.

## Diagnosis rules (verified)

- **Missing scope returns `404 {"message":"not found"}`, never 403**, for tailnet-level OAuth credentials. A single 404 cannot distinguish *missing scope* / *feature not enabled* / *empty resource*. Diagnose by **control experiment**: under the same credential, a known-granted endpoint returns 200 and a known-ungranted one returns 404; whichever group the tested endpoint falls in is its class.
- **`401`** = invalid/expired credential (unambiguous).
- **`403`** (e.g. `feature not available on current billing plan`) = the scope passed and a **plan gate** fired — a different failure class from missing scope.
- Org-level scopes work on a tailnet OAuth client once granted (`tailnets:read` → `GET /organizations/-/tailnets` 200). `displayName` there is the account display name, **not** the tailnet DNS name; take the `-n` identifier from `config profiles list`.
- The adapter maps `insufficient scope` text to the `auth` error kind and links here.

## Required scopes per feature

| Feature | tscli call | Read scope | Write scope | Notes |
|---|---|---|---|---|
| devices / my-devices / exit-nodes / device-detail / subnet-routes | `list devices`, `get device`, routes | `devices:core:read`, `devices:routes:read`, `devices:posture_attributes:read` | — | self-resolution reuses device data |
| device writes (rename/tags/authorize/expiry/ip/routes) + cleanup | `set device …`, `device-cleanup` | — | `devices:core`, `devices:routes`, `devices:posture_attributes` | tag writes limited to tags preselected on the client |
| single-device delete | — | — | `devices:core` | **not exposed by tscli 0.12** (upstream gap, not a scope issue) |
| auth keys | `list/create/delete keys` | `auth_keys:read` | `auth_keys` | credential-type dependent (below) |
| status / menubar / doctor | `list devices` + `get dns configuration` | `devices:core:read` (+ `dns:read`) | — | dns:read for MagicDNS derivation |
| services | `list services` | `services:read` | — | also needs Services enabled on the tailnet; 404 can't distinguish (control experiment) |
| DNS views + split-dns edit | `get/set dns …` | `dns:read` | `dns` | |
| policy view / edit | `get/set policy` | `policy_file:read` | `policy_file` | **read bundles `devices:core:read` + `devices:posture_attributes:read`; write bundles `devices:posture_attributes` + `devices:core:read`** (upstream requirement). `get policy` is HuJSON text |
| users / device-invites / contacts | `list users`, `list invites device`, `get contacts` | `users:read`, `device_invites:read`, `account_settings:read` | `users`, `device_invites`, `account_settings` | `user-invites` is under **no** OAuth scope (below) |
| tailnet settings | `get/set settings` | `feature_settings:read` | `feature_settings` | `GET /settings` is **per-field scoped**: policy fields → `policy_file`, HTTPS certs → `networking_settings`, most others → `feature_settings` |
| webhooks | `list/create/update/delete webhooks` | `webhooks:read` | `webhooks` | |
| oauth-apps | `list/create/update/delete oauth-apps` | `oauth_apps:read` | `oauth_apps` | node-attribute apps also need `devices:posture_attributes` |
| cross-tailnet discovery | `list tailnets` | `tailnets:read` (org-level) | — | |
| posture integrations (deferred) | — | `feature_settings:read` | `feature_settings` | N12 not built |
| audit-log config (read) | `list logs config` | `logs:configuration:read` | — | tscli 0.12 local credential bug blocks the call (upstream) |

Any scope also permits `GET /tailnet/{tailnet}/keys/{keyId}` (read the current credential's metadata) — a future doctor enhancement.

**Out of scope (Personal subscription boundary):** network flow logs (`logs:network`) and log streaming (`log_streaming`) are **paid-plan features** — permanently excluded, not TODO. The Personal-plan scope picker has no Network flow logs entry; `log_streaming` returns 403 billing-plan. Do not add grants or views for them.

## Current grant set

Credential: `~/.tscli.yaml` profile, `auth-type: oauth` (tailnet-level trust credentials).

**Granted (verified):**
```
auth_keys  devices:core  devices:routes  dns
services:read  policy_file:read  devices:posture_attributes:read  devices:posture_attributes  tailnets:read
users:read  account_settings:read  feature_settings:read  webhooks:read  oauth_apps:read
networking_settings:read  device_invites:read  logs:configuration:read
```
All read views are unblocked. `networking_settings:read` is consumed via `get settings` (which returns `httpsEnabled/regionalRoutingOn/routeSelection/aclsExternallyManagedOn`); there is no separate `networking-settings` subcommand. `logs:configuration:read` is granted but tscli's `list logs config` has a local credential-validation bug (HTTP never sent) — upstream issue.

**Not granted — write scopes (batch B), required for real-write acceptance of the implemented write surfaces:**
```
policy_file  users  device_invites  account_settings  feature_settings  webhooks  oauth_apps  networking_settings
```
The write code is implemented and gated by Write Protection (default ON). Until these are granted in the Admin Console, writes reaching the API return 404 (missing-scope disguise). `policy_file` write should be granted alongside `devices:core:read` (the bundle literally wants the `:read` variant). Device writes (FR-B6) need **no** new grants — `devices:core`/`devices:routes`/`dns` already cover them.

## Credential-type auth model (keys)

Tailscale has two auth methods ([tailscale-api#authentication](https://tailscale.com/docs/reference/tailscale-api#authentication)); the extension supports both:
- **Full-access API key** — bound to its creator (a user). Creates **user-owned** auth keys by default (no tags required; the device leaves when that user does).
- **Trust credentials (OAuth client)** — no user owner; can only create **tag-owned** keys. Empty tags → 400 `tailnet-owned auth key must have tags set`; a tag not preselected on the client → 400 `requested tags [...] are invalid or not permitted`.

The keys form's Owner dropdown expresses this (default tag-owned; tag mode validates non-empty tags, user mode ignores tags — only works with an API key). tscli 0.12 lacks `--user`, which only blocks targeting *another* user as owner. These 400s classify as `bad-request`, not `auth`.

The dev client's configured tag set was observed as `{tag:tscli}` — **an observation of this machine's client, not a project convention**. The extension is tag-name agnostic: free-text input, validating only non-emptiness in tag mode. Each installer uses their own client's actual tag set.

**`user-invites` is under no OAuth scope:** `device_invites(:read)` covers only `/device/{id}/device-invites` and `/device-invites/{id}`. tscli `list invites user` hits `/user-invites`, which appears in no scope — structurally unavailable to trust credentials (a Tailscale platform/scope gap, not an authorization mistake). Probe device invites with `list invites device`.

## Other notes

- **Surge data-plane (ADR-0007)** has no scope impact — pure local `surge-cli`, read-only, opt-in; touches no Tailscale HTTP endpoint.
- **Publishing:** `package.json` omits `owner` (valid when not in a Raycast org; `ray publish` attributes to the GitHub-linked personal account). `ray lint` validates a set owner only against `/api/v1/organizations/<handle>`, which 404s for personal accounts — do not add an owner to "fix" this.
- **Tracking:** if scope names or endpoint behavior change with the API (especially legacy `devices`/`acl` retirement), update this file per [ADR-0006](adr/0006-tracking-alignment-baseline.md).
