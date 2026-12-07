/** Which color the eyedropper should pick. */
export type PickTarget = "foreground" | "background" | "both";

/** The result that opens after a pick. */
export type PickFlow = "contrast" | "vision" | "matrix" | "palette";

/** Data passed between the commands with `launchCommand`. */
export type ContrastContext = {
  foreground?: string;
  background?: string;
  /** Set when a result view asks "Pick & Check Contrast" to pick again. */
  pick?: PickTarget;
  /** The result to open after the pick. Default: "contrast". */
  flow?: PickFlow;
  /** Palette Matrix colors. A matrix pick adds to this list. */
  colors?: string[];
  /** Palette generator only: the palette name, kept while you pick a new base color. */
  name?: string;
  /** Matrix only: keep picking colors until Escape. */
  repeat?: boolean;
};
