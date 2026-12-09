import { createElement, Fragment, isValidElement, ReactElement, ReactNode } from "react";
import { reserveValueWidths } from "./reserve-value-width";

const blank = (count: number) => String.fromCodePoint(0x2007).repeat(count);
const label = (props: object) => createElement("Label", props);
const texts = (node: ReactNode): unknown[] => {
  if (Array.isArray(node)) return node.flatMap(texts);
  if (!isValidElement(node)) return [];
  const { text, children } = (node as ReactElement<{ text?: unknown; children?: ReactNode }>).props;
  return [...(text === undefined ? [] : [text]), ...texts(children)];
};

it("pads values before the text, and after it beside an icon so the icon stays close", () => {
  const metadata = createElement(
    "Metadata",
    null,
    label({ title: "Resets By", text: "5%" }),
    createElement(Fragment, null, label({ title: "Session", text: "7% Used", icon: "pie" })),
    label({ title: "Weekly", text: "46% Used", icon: "pie" }),
    label({ title: "Empty", text: "" }),
    label({ title: "Heading" }),
    null,
  );

  expect(texts(reserveValueWidths(metadata))).toEqual([blank(10) + "5%", "7% Used" + blank(1), "46% Used", ""]);
});

it("leaves tags alone so their shaded boxes fit their text", () => {
  const tags = createElement("TagList", { title: "On Pace For" }, createElement("Tag", { text: "5%" }));
  expect(texts(reserveValueWidths(createElement("Metadata", null, tags)))).toEqual(["5%"]);
});

it("leaves values longer than the reserved width unchanged", () => {
  const long = "A value that is already long";
  expect(texts(reserveValueWidths(createElement("Metadata", null, label({ text: long }))))).toEqual([long]);
});
