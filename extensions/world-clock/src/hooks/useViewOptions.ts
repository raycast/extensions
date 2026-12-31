import { useEffect } from "react";
import { useCachedState } from "@raycast/utils";
import { cardStyle, itemLayout } from "../types/preferences";

export type Layout = "List" | "Grid";
export type CardStyle = "Digital" | "Analog";

// A choice made from the action panel, and the preference it overrode.
type Choice<T> = { value: T; preference: string } | undefined;

// Reads a choice made from the action panel, which Raycast's cache keeps across launches.
// The preference is the default, and changing the preference deletes an older choice.
const useChoice = <T extends string>(key: string, preference: string, fallback: T) => {
  const [choice, setChoice] = useCachedState<Choice<T>>(key, undefined);
  // Delete the choice so that it cannot return when the preference changes back.
  useEffect(() => {
    if (choice && choice.preference !== preference) setChoice(undefined);
  }, [choice, preference, setChoice]);
  const value = choice && choice.preference === preference ? choice.value : (preference as T) || fallback;
  return [value, (next: T) => setChoice({ value: next, preference })] as const;
};

export function useViewOptions() {
  const [layout, setLayout] = useChoice<Layout>("layout", itemLayout, "List");
  // Older versions stored "Icon", which shows as Digital.
  const [style, setStyle] = useChoice<CardStyle>("cardStyle", cardStyle, "Digital");
  return {
    layout,
    setLayout,
    cardStyle: style === "Analog" ? "Analog" : ("Digital" as CardStyle),
    setCardStyle: setStyle,
  };
}
