import { LaunchProps } from "@raycast/api";
import { ReportCouponForm } from "./components/ReportCouponForm";
import { normalizeDomain } from "./lib/domain";

interface ReportCouponArguments {
  domain?: string;
}

export default function ReportCouponCommand(props: LaunchProps<{ arguments: ReportCouponArguments }>) {
  const arg = props.arguments?.domain?.trim() || "";
  const initialDomain = arg ? normalizeDomain(arg) || arg : "";

  return <ReportCouponForm initialDomain={initialDomain} autoDetect={!initialDomain} />;
}
