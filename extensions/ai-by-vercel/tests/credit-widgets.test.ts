import { expect, it, vi } from "vitest";
import { GatewayStats, TokenPassStats } from "../src/components/CreditWidgets";
import type { Credits } from "../src/services/credits";

vi.mock("@raycast/api", () => ({
  Widget: { EmptyState: "empty-state", List: "list", Stats: Object.assign(() => null, { Item: "stat" }) },
}));

const now = new Date("2027-01-01T10:30:00Z");
const credits: Credits = {
  asOf: "2027-01-01T10:00:00Z",
  isStale: false,
  gateway: { balanceUSD: 0, lifetimeSpendUSD: 14.5 },
  tokenPass: null,
};

it("only reports an inactive subscription after a successful check", () => {
  const widget = TokenPassStats({ credits, isLoading: false, now });
  expect(widget.props.children[0].props.title).toBe("No Active Token Pass");
});

it("shows the last check time instead of claiming a cached absence is current", () => {
  const widget = TokenPassStats({ credits: { ...credits, isStale: true }, isLoading: false, now });
  expect(widget.props.children[0].props).toMatchObject({
    title: "Token Pass Unavailable",
    subtitle: expect.stringMatching(/^Last checked .*\d/),
  });
});

it("shows a refresh error even if the previous check found no pass", () => {
  const widget = TokenPassStats({ credits, isLoading: false, now, error: "Check your API key" });
  expect(widget.props.children[0].props).toMatchObject({
    title: "Token Pass Unavailable",
    subtitle: "Check your API key",
  });
});

it("does not show unavailable Gateway amounts as zero", () => {
  const gateway = { balanceUSD: null, lifetimeSpendUSD: null };
  const widget = GatewayStats({ credits: { ...credits, gateway }, isLoading: false });
  expect(widget.props.children.filter(Boolean)).toMatchObject([{ props: { title: "AI Gateway Unavailable" } }]);
});

it("keeps a reported zero balance visible when only lifetime spend is missing", () => {
  const gateway = { balanceUSD: 0, lifetimeSpendUSD: null };
  const widget = GatewayStats({ credits: { ...credits, gateway }, isLoading: false });
  expect(widget.props.children.filter(Boolean)).toMatchObject([
    { props: { title: "AI Gateway Unavailable" } },
    { props: { title: "AI Gateway Credit", value: "$0.00" } },
  ]);
});
