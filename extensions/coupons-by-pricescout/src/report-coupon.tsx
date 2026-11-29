import { getPreferenceValues, LaunchProps } from "@raycast/api";
import { ReportCouponForm } from "./components/ReportCouponForm";
import { normalizeDomain } from "./lib/domain";

export default function ReportCouponCommand(props: LaunchProps<{ arguments: Arguments.ReportCoupon }>) {
  const prefs = getPreferenceValues<Preferences>();
  const arg = props.arguments?.domain?.trim() || "";
  const initialDomain = arg ? normalizeDomain(arg) || arg : "";

  return (
    <ReportCouponForm
      initialDomain={initialDomain}
      autoDetect={!initialDomain && prefs.autoDetectContext !== false}
      isRoot
    />
  );
}
