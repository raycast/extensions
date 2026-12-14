import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { callTool, fmt, SITE } from "./api";

// The banks the transfer_options tool covers, by the country the card is issued in.
const BANKS: [string, [string, string][]][] = [
  [
    "United States",
    [
      ["amex_mr", "Amex Membership Rewards"],
      ["chase_ur", "Chase Ultimate Rewards"],
      ["capital_one", "Capital One Miles"],
      ["citi_ty", "Citi ThankYou"],
      ["bilt", "Bilt Rewards"],
      ["wells_fargo", "Wells Fargo Rewards"],
      ["us_bank", "U.S. Bank"],
      ["rove", "Rove Miles"],
    ],
  ],
  [
    "Europe",
    [
      ["amex_mr_uk", "Amex UK"],
      ["amex_mr_de", "Amex Germany"],
      ["amex_mr_fr", "Amex France"],
      ["amex_mr_nl", "Amex Netherlands"],
      ["amex_mr_be", "Amex Belgium"],
      ["amex_mr_es", "Amex Spain"],
      ["amex_mr_it", "Amex Italy"],
      ["amex_mr_se", "Amex Sweden"],
      ["amex_mr_ch", "Amex Switzerland"],
      ["revolut_eu", "Revolut (EU)"],
      ["revolut_uk", "Revolut (UK)"],
    ],
  ],
  [
    "Canada",
    [
      ["amex_mr_ca", "Amex Canada"],
      ["rbc_avion_ca", "RBC Avion"],
    ],
  ],
  [
    "Australia",
    [
      ["amex_mr_au", "Amex Australia"],
      ["anz_au", "ANZ"],
      ["westpac_au", "Westpac"],
      ["nab_au", "NAB"],
      ["cba_au", "Commonwealth Bank"],
    ],
  ],
  [
    "Asia",
    [
      ["amex_mr_sg", "Amex Singapore"],
      ["dbs_sg", "DBS"],
      ["uob_sg", "UOB"],
      ["citi_sg", "Citi Singapore"],
      ["hsbc_sg", "HSBC Singapore"],
      ["amex_mr_hk", "Amex Hong Kong"],
      ["hsbc_hk", "HSBC Hong Kong"],
      ["citi_hk", "Citi Hong Kong"],
      ["scb_hk", "Standard Chartered Hong Kong"],
    ],
  ],
  [
    "India",
    [
      ["amex_mr_in", "Amex India"],
      ["hdfc_in", "HDFC"],
      ["axis_in", "Axis"],
      ["icici_in", "ICICI"],
    ],
  ],
  [
    "United Arab Emirates",
    [
      ["amex_mr_ae", "Amex UAE"],
      ["enbd_ae", "Emirates NBD"],
      ["mashreq_ae", "Mashreq"],
      ["fab_ae", "First Abu Dhabi Bank"],
    ],
  ],
];

type Path = {
  to: string;
  to_name: string;
  type: string;
  ratio: string;
  miles_if_all_transferred: number;
  checked: string;
  notes: string | null;
  transfer_time: string | null;
  active_bonus: { bonus_pct: number; ratio_with_bonus: string; ends: string; issuer_confirmed: boolean } | null;
};
type Result = { as_of: string; paths: Path[] };

const POINTS = 10000;

export default function Command() {
  const [bank, setBank] = useCachedState<string>("bank", "amex_mr");
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (b: string) =>
      callTool<Result>("transfer_options", { target_programs: [], balances: [{ bank: b, points: POINTS }], cards: [] }),
    [bank],
  );
  const paths = data?.paths ?? [];
  const groups: [string, Path[]][] = [
    ["Airlines", paths.filter((p) => p.type === "airline")],
    ["Hotels", paths.filter((p) => p.type === "hotel")],
    ["Other", paths.filter((p) => p.type !== "airline" && p.type !== "hotel")],
  ];
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter partners"
      searchBarAccessory={
        <List.Dropdown tooltip="Card currency and country" value={bank} onChange={setBank}>
          {BANKS.map(([region, list]) => (
            <List.Dropdown.Section key={region} title={region}>
              {list.map(([id, name]) => (
                <List.Dropdown.Item key={id} value={id} title={name} />
              ))}
            </List.Dropdown.Section>
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load partners"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      {groups.map(([title, list]) =>
        list.length ? (
          <List.Section key={title} title={title} subtitle={`${fmt(POINTS)} points become`}>
            {list.map((p) => (
              <List.Item
                key={p.to}
                title={p.to_name}
                subtitle={`ratio ${p.ratio}`}
                accessories={[
                  ...(p.active_bonus
                    ? [
                        {
                          tag: {
                            value: `+${p.active_bonus.bonus_pct}% until ${p.active_bonus.ends}`,
                            color: Color.Green,
                          },
                          tooltip: `${p.active_bonus.ratio_with_bonus} with the bonus${p.active_bonus.issuer_confirmed ? "" : " (reported by blogs, not yet on the bank's page)"}`,
                        },
                      ]
                    : []),
                  { text: fmt(p.miles_if_all_transferred) },
                  { date: new Date(p.checked), tooltip: `Checked ${p.checked}` },
                ]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser
                      title="Open Transfer Partners Guide"
                      url={`${SITE}/transfer-partners?utm_source=raycast`}
                    />
                    <Action.CopyToClipboard title="Copy Ratio" content={`${p.to_name}: ${p.ratio}`} />
                    <Action.OpenInBrowser
                      title="Ask Mila"
                      icon={Icon.Message}
                      url={`${SITE}/gate?utm_source=raycast`}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ) : null,
      )}
    </List>
  );
}
