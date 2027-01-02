import { GatewayStats } from "../components/CreditWidgets";
import { useCredits } from "../hooks/useCredits";

export default function GatewayCredits() {
  const props = useCredits("gateway");
  return <GatewayStats {...props} />;
}
