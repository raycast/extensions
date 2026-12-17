import { Action, ActionPanel, Form, Icon, List, Toast, popToRoot, showToast, useNavigation } from "@raycast/api";
import { CleanupFilters, applyDeviceCleanup, previewDeviceCleanup } from "./api/tscli";
import { failureText } from "./components/DeviceForms";

/**
 * FR-B6 / N3 — bulk cleanup of disconnected devices.
 * Three deliberate gates (REQUIREMENTS FR-C3 confirmation + FR-B6 triple gate):
 *   1. tscli itself defaults to a DRY RUN (`delete devices` without --confirm);
 *      the preview shows its raw text verbatim — nothing is parsed away.
 *   2. Applying requires typing DELETE in a form.
 *   3. The adapter additionally enforces Write Protection (assertWritable) —
 *      while the guard is ON this command can preview but never delete, and
 *      the failure toast points at the toggle.
 * NOTE: single-device delete is NOT available in tscli 0.12 (`delete device`
 * is only a group: invite/posture/routes) — recorded ❌ in COMPARISON N3.
 * Navigation: the filter Form is the root view (Raycast shows the command
 * title there — no root navigationTitle); the dry-run preview is PUSHED onto
 * the stack, so Esc returns to the filters, and the confirm form is pushed
 * from the preview. Each pushed view carries its label in a section heading /
 * its own non-root navigation title instead.
 */
export default function DeviceCleanup() {
  return <FilterForm />;
}

function CleanupPreview(props: { filters: CleanupFilters; text: string }) {
  const { pop } = useNavigation();
  const lines = props.text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <List searchBarPlaceholder="Inspect candidates…">
      <List.Section
        title={`Cleanup Preview · tscli dry-run output · ${lines.length} line${lines.length === 1 ? "" : "s"}`}
      >
        {lines.length === 0 && (
          <List.Item
            title="Nothing matched"
            subtitle="The dry run returned no candidates — no device would be deleted."
            icon={Icon.Checkmark}
          />
        )}
        {lines.map((l, i) => (
          <List.Item key={i} title={l} icon={Icon.Document} />
        ))}
        <List.Item
          title="Apply deletion…"
          subtitle="Requires typing DELETE. Blocked while Write Protection is ON (FR-C5)."
          icon={Icon.Trash}
          actions={
            <ActionPanel>
              <Action.Push
                title="Type DELETE to Confirm"
                icon={Icon.Trash}
                target={<ConfirmForm filters={props.filters} candidateLines={lines.length} />}
              />
            </ActionPanel>
          }
        />
        <List.Item
          title="Back to filters"
          subtitle="Adjust the window/filters and re-run the dry run"
          icon={Icon.ArrowLeft}
          actions={
            <ActionPanel>
              <Action title="Back to Filters" icon={Icon.ArrowLeft} onAction={pop} />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function filtersFrom(v: { lastSeen: string; ephemeral: boolean; include: string; exclude: string }): CleanupFilters {
  const split = (s: string) =>
    (s ?? "")
      .split(/[,\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
  return {
    lastSeen: v.lastSeen.trim() || undefined,
    ephemeralOnly: v.ephemeral,
    include: split(v.include),
    exclude: split(v.exclude),
  };
}

function FilterForm() {
  const { push } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Dry-Run Preview"
            onSubmit={async (v: { lastSeen: string; ephemeral: boolean; include: string; exclude: string }) => {
              const filters = filtersFrom(v);
              try {
                const text = await previewDeviceCleanup(filters);
                push(<CleanupPreview filters={filters} text={text} />);
              } catch (e) {
                await showToast({ style: Toast.Style.Failure, title: "Preview failed", message: failureText(e) });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="**Cleanup Filters** — selects devices whose *last seen* is older than the window (tscli `delete devices`, dry run first — nothing is deleted on this screen)." />
      <Form.TextField
        id="lastSeen"
        title="Disconnected longer than"
        placeholder="24h (accepts 15m / 24h / 7d forms)"
        defaultValue="24h"
      />
      <Form.Checkbox id="ephemeral" label="Only ephemeral devices" defaultValue={false} />
      <Form.Description text="Include/exclude match by PARTIAL device name (repeat with commas). Narrow filters first, preview, then confirm." />
      <Form.TextField
        id="include"
        title="Include name fragments"
        placeholder="e.g. tv, old-laptop (empty = all matching the window)"
      />
      <Form.TextField id="exclude" title="Exclude name fragments" placeholder="e.g. nas, router" />
    </Form>
  );
}

function ConfirmForm(props: { filters: CleanupFilters; candidateLines: number }) {
  const { filters, candidateLines } = props;
  const describe = (f: CleanupFilters) =>
    [
      f.lastSeen ? `last-seen > ${f.lastSeen}` : "default window",
      f.ephemeralOnly ? "ephemeral only" : null,
      f.include?.length ? `include [${f.include.join(", ")}]` : null,
      f.exclude?.length ? `exclude [${f.exclude.join(", ")}]` : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <Form
      navigationTitle="Confirm Deletion"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Delete Devices"
            onSubmit={async (v: { typed: string }) => {
              if (v.typed.trim().toUpperCase() !== "DELETE") {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Confirmation mismatch",
                  message: "Type DELETE exactly to proceed.",
                });
                return;
              }
              try {
                const out = await applyDeviceCleanup(filters);
                await showToast({
                  style: Toast.Style.Success,
                  title: "Bulk cleanup applied",
                  message: out.split("\n").slice(0, 2).join(" · ").slice(0, 160),
                });
                popToRoot();
              } catch (e) {
                await showToast({ style: Toast.Style.Failure, title: "Cleanup failed", message: failureText(e) });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`**Irreversible.** Matching devices are removed from the tailnet and their keys revoked — each must be re-added manually.\n\nFilter: ${describe(filters)}\nDry-run reported ${candidateLines} output line(s).\n\nType DELETE below (Write Protection must be OFF — FR-C5).`}
      />
      <Form.TextField id="typed" title="Typed confirmation" placeholder="DELETE" />
    </Form>
  );
}
