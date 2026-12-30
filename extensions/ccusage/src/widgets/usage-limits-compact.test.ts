import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { ReactElement, ReactNode } from "react";
import type { UsageLimitData } from "../types/usage-types";
import UsageLimitsCompact from "./usage-limits-compact";

let mockData: UsageLimitData;
let mockRemaining = false;

jest.mock(
  "@raycast/api",
  () => {
    const Action = Object.assign(() => null, { Open: () => null, OpenInBrowser: () => null });
    const List = Object.assign(() => null, { Item: () => null });
    return {
      Action,
      ActionPanel: () => null,
      Color: {},
      Icon: {},
      LaunchType: {},
      Widget: { List, EmptyState: () => null },
      getPreferenceValues: () => ({}),
      launchCommand: jest.fn(),
    };
  },
  { virtual: true },
);
jest.mock("@raycast/utils", () => ({ getProgressIcon: () => "pie" }), { virtual: true });
jest.mock("../preferences", () => ({ showRemainingUsage: () => mockRemaining }));
jest.mock("../hooks/useClaudeUsageLimits", () => ({
  useClaudeUsageLimits: () => ({ data: mockData, isUsageLimitsAvailable: true }),
}));

type Props = { children?: ReactNode; id?: string; title?: string; accessories?: { text: unknown }[] };

// Every row the widget would draw, with its title and the text of its last accessory
function renderedRows(node: ReactNode): [string, unknown][] {
  if (Array.isArray(node)) return node.flatMap(renderedRows);
  if (!node || typeof node !== "object") return [];
  const element = node as ReactElement<Props>;
  if (typeof element.type === "function" && element.type.name === "ExtraUsageItem") {
    return renderedRows((element.type as (props: unknown) => ReactElement)(element.props));
  }
  const { id, title, accessories, children } = element.props;
  if (id) return [[title ?? "", (accessories?.at(-1)?.text as { value?: string } | undefined)?.value]];
  return renderedRows(children);
}

const extraUsage = { is_enabled: true, used_credits: 30000, monthly_limit: 150000 };

describe("UsageLimitsCompact", () => {
  beforeEach(() => {
    mockRemaining = false;
  });

  it("shows a credit-billed account's spend once", () => {
    mockData = { five_hour: null, seven_day: null, extra_usage: extraUsage };

    expect(renderedRows(UsageLimitsCompact())).toEqual([["Usage Credits", "$300 / $1,500"]]);
  });

  it("keeps the extra usage line below the windows of other accounts", () => {
    mockData = { five_hour: { utilization: 40, resets_at: null }, seven_day: null, extra_usage: extraUsage };

    expect(renderedRows(UsageLimitsCompact()).map(([title]) => title)).toEqual(["5-Hour", "Extra Usage"]);
  });

  it("shows the reported percentage when the spend is unknown", () => {
    mockData = {
      five_hour: null,
      seven_day: null,
      extra_usage: { ...extraUsage, used_credits: null, utilization: 20 },
    };

    expect(renderedRows(UsageLimitsCompact())).toEqual([["Usage Credits", "20%"]]);
    mockRemaining = true;
    expect(renderedRows(UsageLimitsCompact())).toEqual([["Usage Credits", "80% left"]]);
  });

  it("stops the remaining percentage at 0% when a window is over its limit", () => {
    mockRemaining = true;
    mockData = { five_hour: { utilization: 107, resets_at: null }, seven_day: null };

    expect(renderedRows(UsageLimitsCompact())).toContainEqual(["5-Hour", "\u20070% left"]);
  });
});
