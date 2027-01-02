import { TokenPassStats } from "../components/CreditWidgets";
import { useCredits } from "../hooks/useCredits";

export default function TokenPass() {
  const props = useCredits("token-pass");
  return <TokenPassStats {...props} now={new Date()} />;
}
