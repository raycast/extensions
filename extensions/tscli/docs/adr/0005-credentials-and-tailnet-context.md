# 0005. Credentials and multi-tailnet context: reuse tscli config, never write back user global state

- Status: Accepted
- Date: 2026-12-16

## Context

tscli's own configuration model (upstream README + local v0.12.0 verification):

- Credentials and default tailnet come from flags → environment variables (`TAILSCALE_API_KEY`/`TAILSCALE_TAILNET`) → `~/.tscli.yaml` (with `active-tailnet` and multi-tailnet `profiles`);
- `tscli config profiles set-active <name>` **persistently modifies** the user CLI's global active profile;
- global `-n/--tailnet` overrides the tailnet context per call.

The official extension's "Switch Account" switches the macOS client login account; this project's corresponding semantic is switching the **API scope (tailnet)**. Raycast preferences are plaintext local config, unsuitable for storing an API key.

## Decision

1. **Zero credential storage in the extension**: no API key in Raycast preferences / code; the tscli subprocess **inherits as-is** the user shell's environment variables and `~/.tscli.yaml`. Missing credentials report a unified auth error pointing to `tscli config setup` (doctor items ②③).
2. **Maintain a "session active tailnet" in the extension** (in memory + persisted via the Raycast preference `tailnetOverride`), implemented by injecting `-n <tailnet>` on every call; **never call** `config profiles set-active`, never modify `~/.tscli.yaml` — avoiding Raycast-side operations silently changing tscli's behavior in the user's terminal (minimize write side effects).
3. The `switch-tailnet` command = read `tscli config profiles list` to present candidates + update the session active tailnet. Semantically it is a **substitute implementation** of the official "Switch Account" (🔁); the copy does not impersonate "account".
4. Tailnets without a profile: fall back to the environment-variable key (tscli's own precedence); the extension does not probe a key's per-tailnet ownership — errors surface from tscli.

## Consequences

- Positive: clear security boundary (credential lifecycle belongs entirely to tscli/the user); no cross-contamination with the user's CLI habits; honest multi-tailnet semantics.
- Negative: if a tailnet has no key in its profile and no `TAILSCALE_API_KEY` in the environment, the user must configure it in the terminal (doctor points the way); the "session tailnet" and "CLI active profile" may differ, so status/menubar must prominently show the current tailnet name (preference P5).

## Alternatives

- A real `set-active` switch (closer to the official "switch takes global effect"): pollutes the user's terminal context with unexpected rollback semantics — rejected.
- Extension-managed API key (stored in preferences): Raycast preferences are not encrypted storage, enlarging the leak surface and violating the "reuse tscli" founding narrative — rejected.
