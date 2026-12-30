import { getPreferenceValues } from "@raycast/api";

export const { language, showIPv6, coordinatesFormat, showPrivacyLists } =
  getPreferenceValues<Preferences.MyIpGeolocation>();

export interface CopyIpArguments {
  ipType: string;
  ipVersion: string;
}

export enum IpType {
  LOCAL = "Local",
  PUBLIC = "Public",
}

export enum IpVersion {
  IPV4 = "IPv4",
  IPV6 = "IPv6",
}
