import { Children, cloneElement, isValidElement, ReactElement, ReactNode } from "react";

const FIGURE_SPACE = String.fromCodePoint(0x2007); // Blank, and exactly one digit wide.
const MIN_LENGTH = 12;
const MIN_LENGTH_WITH_ICON = 8; // "46% Used".

type LabelProps = { title?: unknown; text?: unknown; icon?: unknown; children?: ReactNode };

/** Padding goes after a value beside an icon, since Raycast puts the icon right next to the text. */
const padded = (text: string, hasIcon: boolean) =>
  hasIcon ? text.padEnd(MIN_LENGTH_WITH_ICON, FIGURE_SPACE) : text.padStart(MIN_LENGTH, FIGURE_SPACE);

/**
 * Raycast can keep a row's measured width when its value changes in place, turning "46%" into "4..%"
 * once fresh data replaces a shorter cached value. Values start at a fixed width, so a longer one still fits.
 * ponytail: padding counts characters, so a same-length but wider value can still clip. Drop this if Raycast fixes it.
 */
const reserve = (node: ReactNode): ReactNode => {
  if (!isValidElement(node)) return node;
  const { title, text, icon, children } = (node as ReactElement<LabelProps>).props;
  // Only a TagList has both a title and children. Padding its tags would stretch their shaded boxes.
  if (title !== undefined && children !== undefined) return node;
  return cloneElement(node as ReactElement<LabelProps>, {
    ...(typeof text === "string" && text ? { text: padded(text, Boolean(icon)) } : {}),
    ...(children === undefined ? {} : { children: Children.map(children, reserve) }),
  });
};

export const reserveValueWidths = (metadata: ReactNode): ReactNode => reserve(metadata);
