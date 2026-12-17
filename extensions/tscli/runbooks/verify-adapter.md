# Verify adapter (tscli / surge smoke test)

**When to use:** after changing `src/api/tscli.ts` or `src/api/surge.ts`, before touching UI; or to validate an adapter function / write-safety against the real tailnet.

**Source of truth:** [CLAUDE.md](../CLAUDE.md) "Commands" + "Ground truth" (the facts). This file is the *procedure* only. There is no test framework; this is the standard adapter verification.

## Procedure

1. Create an `@raycast/api` stub at `/tmp/raycast-stub.cjs` exporting:
   - `getPreferenceValues: () => ({})`
   - `LocalStorage: { getItem, setItem, removeItem }` backed by an in-memory Map
   - `environment: { isDevelopment: true, raycastVersion: "stub" }`
2. Bundle the adapter (or a small test entry that re-exports the functions under test plus `TscliError`):
   ```
   npx esbuild src/api/tscli.ts --bundle --platform=node --format=cjs \
     --alias:@raycast/api=/tmp/raycast-stub.cjs --outfile=/tmp/tscli-adapter.cjs
   ```
   A test entry may import repo files by absolute path and re-export them; bundle that entry instead so `instanceof TscliError` works within one bundle.
3. **Read-only probes:** in node, `require()` the bundle and call read functions (`listDevices`, `getDnsConfiguration`, `listServices`, …). Assert shapes against CLAUDE.md Ground truth. These hit the live tailnet read-only.
4. **Write-safety (fail-closed):** with Write Protection default ON, every write function must throw kind `write-blocked` **before spawning** (zero process spawn). Assert this for each write function.
5. **argv legality (optional, safe):** to prove a write's argv is valid and actually spawns, set the override off via `setWriteProtectionOverride("off")`, call the write with a **fake** id (e.g. fake nodeId) → expect `not-found` (proves a real spawn, touches no real resource). Re-enable protection afterwards (`"on"` or reset to preference).
6. Clean up temp files.

## Safety / privacy

- Redact all probe output: never print or commit the real tailnet DNS name, account emails, device names/IDs, IPs, keys/tokens. Use placeholders.
- Never enable tscli `--debug` in a way that logs the `Authorization` header (FR-C4).
- Surge channel: only the pinned read-only query; the off-gate must throw `api-denied` without spawning.
