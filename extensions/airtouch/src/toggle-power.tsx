import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getSystemState, setAirConditioner } from "@oscartbeaumont/airtouch";
import { getConfig, getDefaultAcId } from "./lib/config";
import { formatTemperature } from "./lib/format";

export default async function Command() {
  try {
    const config = getConfig();
    const acId = getDefaultAcId();
    const state = await getSystemState(() => config);
    const ac = state.acs.find((candidate) => candidate.id === acId);
    if (!ac) {
      await showHUD(
        state.acs.length === 0
          ? "AirTouch: no AC units reported"
          : `AirTouch: configured AC unit (ID ${acId}) was not reported`,
      );
      return;
    }
    const target = ac.on ? "off" : "on";
    const result = await setAirConditioner(() => config, {
      acId: ac.id,
      power: target,
    });
    await showHUD(
      result.verified
        ? `AirTouch: ${target === "on" ? "On" : "Off"} · ${formatTemperature(result.ac.setpoint)}`
        : `AirTouch: power change to ${target} not confirmed`,
    );
  } catch (error) {
    await showFailureToast(error, { title: "AirTouch power change failed" });
  }
}
