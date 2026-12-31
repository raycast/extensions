import { Action, ActionPanel, Color, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { groupByVendor, type ModelPair, type ModelRow, pairKey } from "../lib/models";
import { errorText } from "./deliver";
import { modelStore, prefs } from "./storage";
import { useModelRows } from "./use-model-rows";
import { RAYCAST_AI } from "../lib/models";
import { canUseRaycastAI } from "./raycast-ai";

/** Unpin Model, on every model row and on the empty view. */
const unpinAction = (onUnpin: () => void) => <Action title="Unpin Model" icon={Icon.TackDisabled} onAction={onUnpin} />;

/**
 * fabric's models, one section per vendor. With `pattern`, ↵ pins the chosen model to it (Result
 * and Manage Fabric); without, it is Manage Fabric's Models list, where ↵ copies the name.
 * A plain function, not a component, so the sections sit directly in the List.
 */
export function modelSections({
  rows,
  pinned,
  onPin,
  onUnpin,
}: {
  rows: ModelRow[];
  pinned?: ModelPair;
  onPin?: (r: ModelRow) => void;
  onUnpin?: () => void;
}) {
  return groupByVendor(rows).map(([vendor, rs]) => (
    <List.Section key={vendor} title={vendor} subtitle={`${rs.length}`}>
      {rs.map((r) => {
        const isPin = !!pinned && pairKey(pinned) === pairKey(r);
        const accessories: List.Item.Accessory[] = [];
        if (isPin) accessories.push({ icon: { source: Icon.Tack, tintColor: Color.Yellow }, tooltip: "Pinned" });
        if (r.isDefault) accessories.push({ tag: "fabric's default" });
        return (
          <List.Item
            key={pairKey(r)}
            id={pairKey(r)}
            title={r.model}
            keywords={[vendor]}
            accessories={accessories}
            actions={
              <ActionPanel>
                {onPin && <Action title="Pin Model" icon={Icon.Tack} onAction={() => onPin(r)} />}
                <Action.CopyToClipboard title="Copy Name" content={r.model} />
                <Action.CopyToClipboard title="Copy Vendor and Name" content={pairKey(r)} />
                {onUnpin && pinned && unpinAction(onUnpin)}
              </ActionPanel>
            }
          />
        );
      })}
    </List.Section>
  ));
}

/** Pick the model ↵ uses for `pattern`. A chosen Config's model still wins over it. `rows`: models already loaded (Manage Fabric). */
export function PinModel({ pattern, rows: given }: { pattern: string; rows?: ModelRow[] }) {
  const { pop } = useNavigation();
  const store = modelStore();
  const [pinned, setPinned] = useState<ModelPair>();
  useEffect(() => {
    store.load().then(
      (pins) => setPinned(pins[pattern]),
      () => undefined,
    );
  }, []);
  const loaded = useModelRows(prefs().fabricPath, !given);
  const rows = given ?? loaded.rows;
  const isLoading = !rows;

  const change = async (what: () => Promise<unknown>, done: string) => {
    try {
      await what();
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't save the pin", message: errorText(e) });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: done });
    pop();
  };

  const unpin = () => change(() => store.unpin(pattern), `${pattern} runs on fabric's choice again`);
  const onPin = (r: ModelPair) => change(() => store.pin(pattern, r), `Pinned ${r.model} (${r.vendor}) to ${pattern}`);
  // ISC-125: with Raycast AI on this account, it can be the pin too; ↵ then runs on it.
  const aiRows = useMemo(() => (canUseRaycastAI() ? [{ ...RAYCAST_AI, isDefault: false }] : []), []);
  return (
    <List
      navigationTitle={`Pin a Model to ${pattern}`}
      isLoading={isLoading}
      searchBarPlaceholder="Search models…"
      selectedItemId={pinned && pairKey(pinned)}
    >
      {/* When fabric lists no models, no row carries Unpin, so the empty view does: a pin fabric no longer
          lists still runs. Not while loading, nor when a search hides every row: ↵ there would unpin. */}
      <List.EmptyView
        // With rows listed, Raycast shows this view only when the search text matches none of them.
        title={isLoading ? "Loading models…" : rows?.length ? "No models match" : "fabric listed no models"}
        actions={pinned && rows?.length === 0 && <ActionPanel>{unpinAction(unpin)}</ActionPanel>}
      />
      {modelSections({ rows: aiRows, pinned, onPin, onUnpin: unpin })}
      {modelSections({ rows: rows ?? [], pinned, onPin, onUnpin: unpin })}
    </List>
  );
}
