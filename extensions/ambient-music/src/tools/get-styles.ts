import { allStyles, currentStyle, readState } from "../lib";

/**
 * List every ambient music style with its id, group and description, and what is playing now.
 */
export default function tool() {
  const state = readState();
  return {
    playing: state.playing,
    current: currentStyle(state).id,
    volume: state.volume,
    favorites: state.favs,
    styles: allStyles(state).map((s) => ({ id: s.id, label: s.label, group: s.group, desc: s.desc })),
  };
}
