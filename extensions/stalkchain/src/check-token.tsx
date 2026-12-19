import { Detail, LaunchProps } from "@raycast/api";
import { SOLANA_ADDRESS } from "./format";
import { TokenDetail } from "./token-detail";

export default function Command(props: LaunchProps<{ arguments: Arguments.CheckToken }>) {
  const mint = props.arguments.mint.trim();
  if (!SOLANA_ADDRESS.test(mint)) {
    return (
      <Detail
        markdown={`# Not a Solana mint address\n\n\`${mint}\` is not a valid Solana token mint. No credits were spent.`}
      />
    );
  }
  return <TokenDetail mint={mint} />;
}
