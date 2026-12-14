import { getPreferenceValues, MenuBarExtra, open } from "@raycast/api";
import { useFetch } from "@raycast/utils";

type Result =
  | {
      status: "0";
      message: "NOTOK";
      result: string;
    }
  | {
      status: "1";
      message: "OK";
      result: {
        LastBlock: string;
        SafeGasPrice: string;
        ProposeGasPrice: string;
        FastGasPrice: string;
        suggestBaseFee: string;
        gasUsedRatio: string;
      };
    };

// Etherscan API V2 returns decimal Gwei strings such as "0.208346141". Show whole Gwei from 100 up,
// otherwise three significant digits ("0.208", "15.7").
function formatGwei(value: string) {
  const gwei = Number(value);
  if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(gwei)) throw new Error("Unexpected gas price");
  return gwei >= 100
    ? gwei.toLocaleString("en-US", { maximumFractionDigits: 0, useGrouping: false })
    : gwei.toLocaleString("en-US", { maximumSignificantDigits: 3, useGrouping: false });
}

export default function Command() {
  const { apiKey, hideIcon, hideUnit } = getPreferenceValues<Preferences>();

  const { data, isLoading } = useFetch(
    `https://api.etherscan.io/v2/api?chainid=1&module=gastracker&action=gasoracle&apikey=${apiKey}`,
    {
      mapResult(res: Result) {
        if (res.status === "0") throw new Error(res.result);
        const { result } = res;
        return {
          data: {
            low: formatGwei(result.SafeGasPrice),
            average: formatGwei(result.ProposeGasPrice),
            high: formatGwei(result.FastGasPrice),
          },
        };
      },
    }
  );

  const title = data && `${data.average}${hideUnit ? "" : " Gwei"}`;

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={hideIcon ? undefined : { source: { light: "icon-dark.png", dark: "icon-light.png" } }}
      title={title}
    >
      <MenuBarExtra.Section>
        {data && (
          <>
            <MenuBarExtra.Item icon="🐢" title={`${data.low} Gwei (< 10 min)`} onAction={() => null} />
            <MenuBarExtra.Item icon="🐕" title={`${data.average} Gwei (< 3 min)`} onAction={() => null} />
            <MenuBarExtra.Item icon="🐆" title={`${data.high} Gwei (< 30 sec)`} onAction={() => null} />
          </>
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open with..." />
        <MenuBarExtra.Item title="Etherscan" onAction={() => open("https://etherscan.io/gastracker")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
