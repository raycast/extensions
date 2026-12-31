import DeviceList from "./components/DeviceList";

export default function MyDevices() {
  return (
    <DeviceList filter={(device, status) => device.userid === status.Self.UserID.toString()} showLoginName={false} />
  );
}
