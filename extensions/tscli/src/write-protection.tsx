import { Action, ActionPanel, Detail, Icon, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { setWriteProtectionOverride, writeProtectionStatus } from "./api/tscli";

/**
 * FR-C5 — Write Protection control (➕ beyond the official extension).
 * Global fail-closed guard: when ON, every write-type API call is rejected in
 * the adapter (create/revoke keys, DNS edits, and all future write surfaces).
 * Live switch persists in LocalStorage (commands cannot write preferences);
 * the `writeProtection` preference only supplies the default.
 */
export default function WriteProtection() {
  const { data, isLoading, revalidate } = usePromise(() => writeProtectionStatus(), []);
  const on = data?.on ?? true;
  const source = data?.source ?? "preference";

  const flip = async (target: boolean) => {
    const s = await setWriteProtectionOverride(target);
    await showHUD(s.on ? "Write Protection ON — writes blocked" : "Write Protection OFF — writes allowed (careful)");
    void revalidate();
  };

  const reset = async () => {
    const s = await setWriteProtectionOverride(null);
    await showHUD(`Reset to preference default — now ${s.on ? "ON" : "OFF"}`);
    void revalidate();
  };

  const md = `# Write Protection

**Mode now:** ${on ? "🔒 ON — read-only (writes blocked in the adapter)" : "🔓 OFF — write calls allowed"}
**State from:** ${source === "override" ? "runtime toggle (persisted)" : "preference default"}

## What this guards
Every write-type Tailscale operation is rejected **in the adapter layer** before any
process spawns: auth key create/revoke, MagicDNS/nameserver/search-path edits — and
all future write surfaces (device rename/tags/authorize, route approval, policy edit).

## What is never affected
Reads (device/service/DNS/policy views, status, menu bar, widgets) always work.
The Surge data-plane channel is read-only by design.

## Notes
- Toggling here persists across sessions and **overrides the preference**;
  "Reset" returns control to the preference checkbox (default ON).
- Preference-only changes matter again only after a Reset (or clearing extension storage).
`;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter…">
      <List.Section title="Write Protection">
        <List.Item
          title={on ? "Write Protection: ON (read-only)" : "Write Protection: OFF (writes allowed)"}
          subtitle={source === "override" ? "set by runtime toggle" : "from preference default"}
          icon={on ? Icon.Lock : Icon.LockUnlocked}
          accessories={on ? [] : [{ text: "⚠ writes enabled", icon: Icon.ExclamationMark }]}
          actions={
            <ActionPanel>
              <Action
                title={on ? "Allow Writes (Turn Off)" : "Block Writes (Turn On)"}
                icon={on ? Icon.LockUnlocked : Icon.Lock}
                onAction={() => void flip(!on)}
              />
              {source === "override" && (
                <Action title="Reset to Preference Default" icon={Icon.ArrowClockwise} onAction={() => void reset()} />
              )}
              <Action.Push title="How It Works" icon={Icon.Info} target={<Detail markdown={md} />} />
            </ActionPanel>
          }
        />
        <List.Item
          title="Currently guarded operations"
          subtitle="keys create/revoke · MagicDNS toggle · nameservers · search paths · (M3: device writes, policy edit)"
          icon={Icon.List}
        />
      </List.Section>
    </List>
  );
}
