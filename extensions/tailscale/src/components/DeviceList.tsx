import { List } from "@raycast/api";
import { useDeviceList } from "../hooks/useDeviceList";
import type { Device, StatusResponse } from "../lib/types";
import DeviceItem from "./DeviceItem";

type DeviceListProps = {
  filter?: (device: Device, status: StatusResponse) => boolean;
  showLoginName?: boolean;
};

export default function DeviceList({ filter, showLoginName = true }: DeviceListProps) {
  const { data: devices, isLoading, errorView } = useDeviceList(filter);
  return (
    <List isLoading={isLoading}>
      {errorView("Couldn’t load devices") ??
        devices?.map((device) => <DeviceItem key={device.key} device={device} showLoginName={showLoginName} />)}
    </List>
  );
}
