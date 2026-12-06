import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { ResizeForm } from "./components/ConvertList";
import { SelectionGate } from "./components/SelectionGate";
import { availableConversions } from "./lib/actions/convert-flows";
import { getPrefs, type Preferences } from "./lib/prefs";

export function Resize({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading } = usePromise(availableConversions, [paths, prefs]);
  const resize = data?.find((c) => c.id === "image:resize");
  if (isLoading) {
    return <List isLoading />;
  }
  if (!resize) {
    return (
      <List>
        <List.EmptyView icon={{ source: Icon.Image, tintColor: Color.SecondaryText }} title="Select images to resize" />
      </List>
    );
  }
  return <ResizeForm paths={paths} conversion={resize} prefs={prefs} />;
}

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <Resize paths={paths} prefs={prefs} />}</SelectionGate>;
}
